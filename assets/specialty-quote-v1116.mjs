const form=document.getElementById('specialtyForm1116'),status=document.getElementById('specialtyStatus1116'),send=document.getElementById('specialtySend1116');
let enabled=false,token=null,widget=null,pending=false,accepted=false,identity=null;
const f=name=>form.elements.namedItem(name);
function controls(){send.disabled=!enabled||!token||pending||accepted;}
function category(){for(const [type,id,key] of [['marine','marine1116','out_of_water'],['aircraft','aircraft1116','aircraft_review_ack']]){const on=f('asset_type').value===type;document.getElementById(id).hidden=!on;f(key).required=on;if(!on)f(key).checked=false;}}
f('asset_type').addEventListener('change',category);category();
async function load(){try{const r=await fetch('/api/quote_first_request',{cache:'no-store',credentials:'same-origin'}),d=await r.json();if(!r.ok||d.enabled!==true||!d.site_key)throw Error();const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.onload=()=>{try{widget=window.turnstile.render('#specialtySecurity1116',{sitekey:d.site_key,callback:t=>{token=t;controls();},'expired-callback':()=>{token=null;controls();},'error-callback':()=>{token=null;controls();if(!identity)status.textContent='Security check unavailable. No inquiry confirmed.';}});enabled=true;controls();form.hidden=false;status.textContent='Complete the asset details and security check for staff review only.';}catch{status.textContent='Security unavailable. Contact Rosie directly.';}};script.onerror=()=>{status.textContent='Security unavailable. Contact Rosie directly.';};document.head.append(script);}catch{status.textContent='Online specialty inquiries are not currently enabled. Contact Rosie directly; no information has been collected.';}}
function lockDetails(locked){
  for(const field of form.querySelectorAll('input,select,textarea')){
    if(!field.closest('#specialtySecurity1116'))field.disabled=locked;
  }
}
function details(){
  const data={};
  for(const k of ['asset_type','dimensions','material','requested_work','asset_condition','service_area','site_access','utilities','full_name','email','phone','website'])data[k]=f(k).value.trim();
  for(const k of ['out_of_water','aircraft_review_ack','photos_available','contact_consent'])data[k]=f(k).checked;
  return data;
}
form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(!enabled||!token||pending||accepted)return;
  const retry=identity!==null;
  if(!retry){
    if(!form.reportValidity())return;
    const data=details();
    if(!data.email&&!data.phone){
      status.textContent='Enter email or telephone.';
      f('email').focus();
      return;
    }
    if(data.phone&&(!/^[+0-9() .-]{7,50}$/.test(data.phone)||data.phone.replace(/\D/g,'').length<7)){
      status.textContent='Enter a telephone number with at least seven digits.';
      f('phone').focus();
      return;
    }
    identity={...data,request_id:crypto.randomUUID()};
  }
  pending=true;
  lockDetails(true);
  controls();
  status.textContent='Submitting staff-review inquiry. Reference: '+identity.request_id+'. No booking or payment.';
  try{
    const r=await fetch('/api/quote_first_request',{
      method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...identity,turnstile_token:token}),signal:AbortSignal.timeout(20000)
    });
    const d=await r.json();
    // A later validation failure cannot rule out a successful earlier write.
    if(!retry&&[400,403,413,415].includes(r.status)&&d?.ok===false){
      identity=null;
      lockDetails(false);
      status.textContent=(d.error||'Check your details.')+' Complete a fresh security check and try again.';
      return;
    }
    if(!r.ok||d?.ok!==true||d.received!==true||d.reference!==identity.request_id||
       d.staff_review_required!==true||d.quote_created!==false||d.booking_created!==false||
       d.payment_taken!==false)throw Error();
    accepted=true;
    form.hidden=true;
    status.textContent='Staff-review inquiry received. Reference: '+d.reference+'. No quote, appointment or payment confirmed.';
    identity=null;
  }catch{
    status.textContent='Receipt unverified. Reference: '+identity.request_id+
      '. Retry here after a fresh security check or contact Rosie with this reference. No booking or payment confirmed.';
  }finally{
    pending=false;
    token=null;
    controls();
    if(!accepted&&widget!==null){
      try{window.turnstile.reset(widget);}
      catch{status.textContent+=' Security unavailable. Contact Rosie directly.';}
    }
  }
});
load();
