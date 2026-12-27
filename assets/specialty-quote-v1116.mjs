const form=document.getElementById('specialtyForm1116'),status=document.getElementById('specialtyStatus1116'),send=document.getElementById('specialtySend1116');
let enabled=false,token=null,widget=null,pending=false,accepted=false,identity=null;
const f=name=>form.elements.namedItem(name);
function controls(){send.disabled=!enabled||!token||pending||accepted;}
function category(){for(const [type,id,key] of [['marine','marine1116','out_of_water'],['aircraft','aircraft1116','aircraft_review_ack']]){const on=f('asset_type').value===type;document.getElementById(id).hidden=!on;f(key).required=on;if(!on)f(key).checked=false;}}
f('asset_type').addEventListener('change',category);category();
const uploadBox=document.getElementById('privatePhoto1214');
f('private_photo').addEventListener('change',()=>{
  f('photo_consent').checked=false;
  f('photo_consent').required=!!f('private_photo').files.length;
});
async function privatePhoto(file,request_id){
  if(uploadBox.hidden||!f('photo_consent').checked||!['image/jpeg','image/png','image/webp'].includes(file.type)||
    !file.size||file.size>4194304)throw Error();
  const bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas');
  try{
    const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
  }finally{bitmap.close();}
  const copy=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.86));
  if(!copy||copy.type!=='image/jpeg'||copy.size>4194304)throw Error();
  async function post(path,data){
    const r=await fetch('/api/'+path,{method:'POST',credentials:'same-origin',redirect:'error',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(20000)});
    if(!r.ok)throw Error();
    return r.json();
  }
  const d=await post('specialty_photo_sign',{request_id,photo_consent:true,size:copy.size});
  if(!d.ok||!d.proof||!d.intake_id||new URL(d.upload_url).protocol!=='https:')throw Error();
  const put=await fetch(d.upload_url,{method:'PUT',headers:{'Content-Type':'image/jpeg'},body:copy,
    credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(45000)});
  if(!put.ok)throw Error();
  const receipt={intake_id:d.intake_id,proof:d.proof};
  const check=await post('public_photo_estimate_complete_v907',receipt);
  if(!check.ok||check.original_upload_verified!==true||check.private_only!==true||
    check.intake_id!==receipt.intake_id||check.customer_media_published!==false)throw Error();
  return receipt;
}
async function load(){try{const r=await fetch('/api/quote_first_request',{cache:'no-store',credentials:'same-origin'}),d=await r.json();if(!r.ok||d.enabled!==true||!d.site_key)throw Error();const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.onload=()=>{try{widget=window.turnstile.render('#specialtySecurity1116',{sitekey:d.site_key,callback:t=>{token=t;controls();},'expired-callback':()=>{token=null;controls();},'error-callback':()=>{token=null;controls();if(!identity)status.textContent='Security check unavailable. No inquiry confirmed.';}});uploadBox.hidden=d.specialty_photo_enabled!==true;enabled=true;controls();form.hidden=false;status.textContent='Complete the asset details and security check for staff review only.';}catch{status.textContent='Security unavailable. Contact Rosie directly.';}};script.onerror=()=>{status.textContent='Security unavailable. Contact Rosie directly.';};document.head.append(script);}catch{status.textContent='Online specialty inquiries are not currently enabled. Contact Rosie directly; no information has been collected.';}}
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
    const file=f('private_photo').files[0];
    if(!retry&&file){
      status.textContent='Preparing your private photo for staff review…';
      try{
        identity.photo_receipt=await privatePhoto(file,identity.request_id);
        identity.photo_consent=true;
      }catch{
        identity=null;
        lockDetails(false);
        status.textContent='Photo could not be verified. Inquiry not submitted. Retry or remove the photo and request staff help.';
        return;
      }
    }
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
       d.payment_taken!==false||(identity.photo_receipt&&
       (d.private_photo_linked!==true||d.intake_id!==identity.photo_receipt.intake_id)))throw Error();
    accepted=true;
    form.hidden=true;
    status.textContent='Staff-review inquiry received. Reference: '+d.reference+(identity.photo_receipt?'. Private photo linked for staff review':'')+'. No quote, appointment or payment confirmed.';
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
