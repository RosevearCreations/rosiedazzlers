// Build 889: customer-facing standalone service basket.
// The live server catalogue, checkout capacity and payment callbacks remain authoritative.
// No customer data is saved in URLs, browser storage or analytics.
import {writeSwitch934,consumeSwitch934,describeSwitch934} from './booking-path-switch-v934.mjs';
import {exactPositiveCad936,minimumSlots936,slotFits936,appointmentKey936,createAvailabilityGate936,manualEstimate1115} from './booking-terms-v936.mjs?v=v1115';
const form=document.getElementById('alaCarteForm889');
const field=name=>form.elements.namedItem(name);
const byId=id=>document.getElementById(id);
const money=cents=>new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'}).format(cents/100);
const status=(id,message)=>{byId(id).textContent=message;};
const selected=new Set();
const quoteRequested907=new Set();
let quoteRequestId907=null;
let catalog=null,policy=null,approved=false,busy=false,uncertain=false;
let availability=null,incoming934=null;
const availabilityGate936=createAvailabilityGate936();
const appointment936=()=>({date:readValue('service_date'),slot:readValue('start_slot'),area:readValue('service_area')});
const basketKey936=()=>JSON.stringify([appointmentKey936(appointment936()),readValue('vehicle_size'),[...selected].sort(),readValue('site_access'),readValue('site_surface'),readValue('site_weather'),readValue('site_runoff')]);
function durationAllowed936(slot){return ['AM','PM','FULL'].includes(slot)&&minimumSlots936(policy)!==null&&(slot==='FULL'||minimumSlots936(policy)===1);}
try{incoming934=consumeSwitch934(sessionStorage,'manual')}catch{}
if(incoming934)field('vehicle_size').value=incoming934.size;
function showSwitch934(){if(!incoming934)return;byId('switchReview934').hidden=false;status('switchStatus934','Vehicle size carried over. Review your earlier selections against the current catalogue.');const list=byId('switchItems934');list.replaceChildren(...describeSwitch934(incoming934,catalog).map(x=>text('li',x)));}
document.querySelectorAll('[data-switch934="smart"]').forEach(a=>a.addEventListener('click',e=>{if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||!readValue('vehicle_size'))return;e.preventDefault();try{writeSwitch934(sessionStorage,'manual',{size:readValue('vehicle_size'),payable_codes:[...selected],quote_codes:[...quoteRequested907]},incoming934);location.assign('/book-smart')}catch{status('checkoutStatus889','Unable to carry choices. Use the normal booking-method link to start fresh, or try again.')}}));
const readValue=name=>String(field(name)?.value||'').trim();
const dateIsCold=date=>/^\d{4}-(11|12|01|02|03)-\d{2}$/.test(date);
const text=(tag,string)=>{const el=document.createElement(tag);el.textContent=string;return el;};
function eligibleItems() {
  const size=readValue('vehicle_size');
  const addons=Array.isArray(catalog?.addons)?catalog.addons:[];
  return addons.filter(x=>x?.standalone_allowed===true && x?.quote_required!==true &&
     exactPositiveCad936(x?.prices_cad?.[size]));
}
function drawServices(){
 const root=byId('standaloneServices889');root.replaceChildren();
 const size=readValue('vehicle_size'),all=Array.isArray(catalog?.addons)?catalog.addons:[];
 const permitted=new Set(eligibleItems().map(x=>x.code));
 const estimate=manualEstimate1115({addons:all,size,selected:[...selected],quotes:[...quoteRequested907],policy});
 for(const code of estimate.removed){selected.delete(code);if(all.some(a=>a.code===code))quoteRequested907.add(code);}
 if(estimate.removed.length)status('basketChange1115','Some selections no longer qualify at this vehicle size or policy. They were removed from the payable basket; review separate staff quote selections.');

 const categories=[...new Set(all.map(x=>String(x.category||x.type||'Other').trim()).filter(Boolean))].sort();
 const chooser=byId('manualCategory907'),was=chooser.value;
 chooser.replaceChildren(new Option('All service types','all'));
 for(const category of categories)chooser.add(new Option(category,category));
 chooser.value=categories.includes(was)?was:'all';
 const search=String(byId('manualAddonSearch907').value||'').trim().toLowerCase();
 const category=chooser.value;
 const sorted=[...all].sort((a,b)=>Number(permitted.has(b.code))-Number(permitted.has(a.code)));
 let visible=0;
 for(const item of sorted){
  const type=String(item.category||item.type||'Other').trim();
  if((category!=='all'&&category!==type)||(search&&![item.name,item.code,type].join(' ').toLowerCase().includes(search)))continue;
  visible++;
  const selectable=approved&&permitted.has(item.code);
  const wrap=document.createElement('div');wrap.className='choice';
  const image=document.createElement('img'),url=String(item.image_url||item.thumbnail_url||'');
  if(/^https:\/\/assets\.rosiedazzlers\.ca\//.test(url)){image.src=url;image.loading='lazy';image.alt='';wrap.append(image);}
  const body=document.createElement('div');body.className='choice-copy';
  body.append(text('strong',String(item.name||item.code||'Detailing extra')),text('small',type));
  const price=Number(item.prices_cad?.[size]);
  const availability=selectable?money(Math.round(price*100))+' CAD · owner-approved standalone price':
    item.quote_required===true?'Staff price / photo assessment required — not charged here':
    item.standalone_allowed!==true?'Package-only or staff-reviewed item':
    'Choose vehicle size or wait for approved pricing';
  body.append(text('small',availability));
  const input=document.createElement('input');input.type='checkbox';
  input.id=(selectable?'service889_':'quote907_')+item.code;
  input.value=item.code;input.checked=(selectable?selected:quoteRequested907).has(item.code);
  const label=document.createElement('label');label.htmlFor=input.id;
  label.append(text('span',selectable?'Add to payable basket':'Request staff quote (NOT in payable basket)'));body.append(label);
  input.addEventListener('change',()=>{
   const target=selectable?selected:quoteRequested907;
   if(input.checked){target.add(item.code);if(selectable)quoteRequested907.delete(item.code);else selected.delete(item.code);}else target.delete(item.code);
   status('basketChange1115','');drawBasket();
  });
  wrap.append(input,body);root.append(wrap);
 }
 byId('manualFilterStatus907').textContent='Showing '+visible+' of '+all.length+' catalogue cards. Filters do not change your basket.';
}
function drawBasket() {
  const root=byId('basketSummary889');root.replaceChildren();
  const size=readValue('vehicle_size');
  const estimate=manualEstimate1115({addons:catalog?.addons,size,selected:[...selected],quotes:[...quoteRequested907],policy});
  const items=estimate.items,total=estimate.subtotal_cents,deposit=estimate.deposit_cents===null?0:estimate.deposit_cents/100;
  for(const a of items)root.append(text('span',a.label),text('strong',money(a.cents)));
  root.append(text('span','Service subtotal before tax / travel'),text('strong',total===null?'Review required':money(total)));
  root.append(text('span','Owner-approved deposit (part of subtotal)'),text('strong',estimate.deposit_cents===null?'Not approved':money(estimate.deposit_cents)));
  root.append(text('span','Estimated remaining service balance before tax / travel'),text('strong',estimate.balance_before_tax_cents===null?'Review selections':money(estimate.balance_before_tax_cents)));
  const quick=byId('liveEstimate1115');quick.replaceChildren(text('strong',total===null?'Review required':money(total)+' CAD'),text('span',' before tax / travel · '+items.length+' payable, '+estimate.quoteCodes.length+' separate quote selection(s)'));
  const quotes=byId('quoteList1115');quotes.replaceChildren();
  for(const code of estimate.quoteCodes){const a=(catalog?.addons||[]).find(x=>x.code===code);quotes.append(text('li',String(a?.name||code)+' — excluded from payable estimate'));}
  byId('quoteListWrap1115').hidden=!estimate.quoteCodes.length;
  if(approved&&Number.isFinite(deposit)&&total!==null&&Math.round(deposit*100)>total)status('basketChange1115','Choose services totalling at least the approved deposit, or request a quote.');
  byId('basketCount907').textContent=items.length+' payable service(s), '+estimate.quoteCodes.length+' quote-only item(s). Only approved standalone items are charged.';
  const slot=readValue('start_slot');
  const min=minimumSlots936(policy);
  for(const opt of field('start_slot').options)if(['AM','PM','FULL'].includes(opt.value))opt.disabled=min===null||(min===2&&opt.value!=='FULL');
  if(slot&&!durationAllowed936(slot))status('availabilityStatus889','The approved standalone policy requires a full-day appointment. Choose Full day.');
  const allowed=estimate.ready&&durationAllowed936(slot)&&!busy&&!uncertain;
  byId('checkout889').disabled=!allowed;
}
async function loadCatalog() {
  try {
    const response=await fetch('/api/pricing_catalog_public',{credentials:'same-origin',cache:'no-store'});
    const data=await response.json();
    if(!response.ok||data?.ok!==true)throw Error('Current service catalogue unavailable.');
    catalog=data;
    policy=data?.booking_rules?.ala_carte_policy||null;
    approved=policy?.enabled===true&&policy?.owner_approved===true&&
      typeof policy?.version==='string'&&!!policy.version.trim()&&
      exactPositiveCad936(policy?.deposit_cad)&&minimumSlots936(policy)!==null;
    const area=field('service_area');area.replaceChildren(new Option('Choose an approved service zone',''));
    const seen=new Set();
    for(const row of Array.isArray(data.service_areas)?data.service_areas:[]){
      const value=String(row.value||row.label||'').trim();
      if(!value||seen.has(value)||!['Oxford County','Norfolk County'].includes(row.county)||row.travel_tier==='quote_required')continue;
      seen.add(value);area.add(new Option(String(row.label||value),value));
    }
    status('catalogStatus889',approved
      ?'Individual services are available under the current owner-approved catalogue. Select a vehicle size and your services.'
      :'Individual service checkout is awaiting owner approval of standalone-eligible items, prices and deposit terms. No payment can be started here. Guided package booking remains available.');
    drawServices();drawBasket();showSwitch934();
  } catch {
    approved=false;status('catalogStatus889','We could not verify the current service catalogue. No standalone checkout is available. Please choose guided booking or contact Rosie.');
    drawServices();drawBasket();showSwitch934();
  }
}
function availabilityMessage(date,slot,data) {
  if(!date||!slot)return 'Choose a date and appointment length to check availability.';
  if(dateIsCold(date))return 'November–March requires staff winter/site approval. Contact Rosie before making a reservation or payment.';
  if(!data?.ok)return 'Availability cannot currently be verified. Do not submit payment.';
  if(data.blocked)return 'That date is blocked for booking.';
  const open=slotFits936(data,date,slot,true);
  return open?'The requested slot currently appears available. Rosie rechecks availability when you submit.':'That slot is not currently available. Choose another.';
}
async function refreshAvailability() {
  const request=appointment936(),{date,slot,area}=request,ticket=availabilityGate936.begin(request);
  availability=null;
  if(!date||!slot||!area){status('availabilityStatus889','Choose a service area, date and appointment length.');return false;}
  if(!durationAllowed936(slot)){status('availabilityStatus889','Choose the owner-approved appointment length.');return false;}
  if(dateIsCold(date)){status('availabilityStatus889',availabilityMessage(date,slot,null));return false;}
  try{
    status('availabilityStatus889','Checking current availability…');
    const u=new URL('/api/availability',location.origin);
    u.searchParams.set('date',date);u.searchParams.set('service_area',area);
    u.searchParams.set('start_slot',slot==='FULL'?'AM':slot);
    u.searchParams.set('duration_slots',slot==='FULL'?'2':'1');
    const res=await fetch(u,{cache:'no-store',credentials:'same-origin'});
    const result=await res.json();
    if(!res.ok||result?.ok!==true)throw Error('not available');
    if(!availabilityGate936.accept(ticket,appointment936()))return false;
    availability=result;status('availabilityStatus889',availabilityMessage(date,slot,result));
    return slotFits936(result,date,slot,true);
  }catch{if(availabilityGate936.accept(ticket,appointment936()))status('availabilityStatus889','Availability could not be verified. Please try again later or contact Rosie.');return false;}
}
function safeProviderUrl(url,provider){
  try{const u=new URL(url);const h=u.hostname.toLowerCase();
    if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
    if(provider==='stripe'&&h==='checkout.stripe.com')return u.toString();
    if(provider==='paypal'&&(h==='paypal.com'||h.endsWith('.paypal.com')))return u.toString();
  }catch{}return null;
}
byId('manualAddonSearch907').addEventListener('input',drawServices);
byId('manualCategory907').addEventListener('change',drawServices);
byId('clearManualBasket907').addEventListener('click',()=>{
 selected.clear();quoteRequested907.clear();status('basketChange1115','');drawServices();drawBasket();
 status('checkoutStatus889','All service selections cleared; no payment was made.');
});
byId('requestManualQuote907').addEventListener('click',async()=>{
 const out=byId('manualQuoteStatus907'),button=byId('requestManualQuote907');
 const full_name=readValue('customer_name'),email=readValue('customer_email'),phone=readValue('customer_phone');
 if(full_name.length<2||(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&phone.replace(/\D/g,'').length<7)){
  out.textContent='Enter a name plus a valid email or phone before requesting a quote.';return;
 }
 const codes=[...new Set([...selected,...quoteRequested907])];
 if(!codes.length){out.textContent='Choose at least one payable or quote-only service card for review.';return;}
 button.disabled=true;if(!quoteRequestId907)quoteRequestId907=crypto.randomUUID();
 out.textContent='Saving your staff-review request, with no payment or appointment…';
 try{
  const response=await fetch('/api/public_photo_quote_v907',{method:'POST',credentials:'same-origin',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({
    client_request_id:quoteRequestId907,topic:'manual_custom',full_name,email,phone,
    vehicle_size:readValue('vehicle_size'),service_area:readValue('service_area'),
    message:readValue('special_notes')||'Please review my manual custom detailing service selections before quoting.',
    requested_service_codes:codes,photo_receipts:[],photo_estimate_links:[],website:''
   })});
  const d=await response.json().catch(()=>null);
  if(!response.ok||!d?.ok||!d.lead_recorded)throw Error(d?.error||'Staff quote not recorded.');
  out.textContent='Staff quote request '+d.lead_id+' recorded. No automatic send, booking or payment.';
 }catch(e){out.textContent=(e.message||'Quote unavailable.')+' If uncertain, ask Rosie to inspect the staff queue before retrying.';button.disabled=false;}
});
form.addEventListener('change',e=>{
  if(e.target?.name==='vehicle_size'){drawServices();drawBasket();}
  if(['service_date','start_slot','service_area'].includes(e.target?.name)){drawBasket();refreshAvailability();}
});
form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(busy||uncertain||!approved||!form.reportValidity())return;
  const currentEstimate=manualEstimate1115({addons:catalog?.addons,size:readValue('vehicle_size'),selected:[...selected],quotes:[...quoteRequested907],policy});
  if(!currentEstimate.ready){status('checkoutStatus889','Review the current compatible service selections before checkout. No booking submitted.');return;}
  const codes=currentEstimate.items.map(a=>a.code);
  if(!codes.length){status('checkoutStatus889','Please choose at least one approved standalone service.');return;}
  const date=readValue('service_date'),slot=readValue('start_slot');
  const site={access:readValue('site_access'),surface:readValue('site_surface'),
    weather:readValue('site_weather'),runoff:readValue('site_runoff')};
  if(dateIsCold(date)||Object.values(site).some((x,i)=>x!==['private_safe','clear_level','suitable','compliant'][i])){
    status('checkoutStatus889','This date or worksite needs staff review. No booking has been submitted; contact Rosie to arrange it.');
    return;
  }
  if(!durationAllowed936(slot)){status('checkoutStatus889','Choose the approved appointment length. No booking submitted.');return;}
  const before936=basketKey936();
  busy=true;drawBasket();
  try{
    status('checkoutStatus889','Checking the slot before preparing payment…');
    const fresh936=await refreshAvailability();
    if(before936!==basketKey936()){status('checkoutStatus889','Your choices changed during the availability check. Review them and submit again. No booking submitted.');return;}
    if(!fresh936||!slotFits936(availability,date,slot,true)){
      status('checkoutStatus889','That date/slot is not currently available. Select another appointment.');return;
    }
    const payload={
      booking_mode:'ala_carte',service_codes:codes,vehicle_size:readValue('vehicle_size'),
      service_date:date,start_slot:slot==='FULL'?'AM':slot,duration_slots:slot==='FULL'?2:1,
      service_area:readValue('service_area'),customer_name:readValue('customer_name'),
      customer_email:readValue('customer_email'),customer_phone:readValue('customer_phone')||null,
      address_line1:readValue('address_line1'),city:readValue('city'),postal_code:readValue('postal_code'),
      payment_provider:readValue('payment_provider'),
      special_notes:readValue('special_notes')||null,
      vehicle:{year:Number(readValue('vehicle_year')),make:readValue('vehicle_make'),model:readValue('vehicle_model')},
      workability_739:site,ack_driveway:field('ack_driveway').checked,
      ack_power_water:true,ack_bylaw:field('ack_bylaw').checked,
      ack_cancellation:field('ack_cancellation').checked,
      media_consent_preference:'estimate_only'
    };
    status('checkoutStatus889','Preparing the verified deposit. Do not click again or go back while it is processing.');
    const response=await fetch('/api/checkout',{method:'POST',credentials:'same-origin',
      headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
    const data=await response.json().catch(()=>null);
    if(!response.ok){
      if(response.status>=500){uncertain=true;
        status('checkoutStatus889','Booking/payment setup could not be confirmed. Please contact Rosie before retrying, to avoid duplicate bookings or payments.');
      } else status('checkoutStatus889',String(data?.error||'Booking not available. Please review your choices and contact Rosie if needed.'));
      return;
    }
    const provider=data?.mode==='paypal'?'paypal':data?.mode==='stripe'?'stripe':null;
    const target=provider?safeProviderUrl(provider==='paypal'?data.approve_url:data.checkout_url,provider):null;
    if(!data?.ok||!target){uncertain=true;status('checkoutStatus889','Booking response needs staff verification before another attempt. Please contact Rosie.');return;}
    status('checkoutStatus889','Opening your secure payment provider. Booking confirmation follows verified payment.');
    window.location.assign(target);
  } catch {
    uncertain=true;status('checkoutStatus889','Network response is uncertain. Do not retry immediately: ask Rosie to verify whether a pending booking exists.');
  } finally {busy=false;drawBasket();}
});
const d=field('service_date'),today=new Date();const localToday=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');d.min=localToday;
loadCatalog();


// Build 909 account save/restore: no name, address, date, slot, price, media or payment stored.
byId('saveManualAccount909')?.addEventListener('click',async()=>{
 if(!catalog){status('checkoutStatus889','Load the current catalogue before saving preferences.');return;}
 const input={mode:'manual',size:readValue('vehicle_size'),
  payable_codes:[...selected],quote_codes:[...quoteRequested907]};
 try{
  const r=await fetch('/api/client/booking_continuity_v909',{method:'POST',
   credentials:'same-origin',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({action:'save_plan',plan:input})});
  const data=await r.json().catch(()=>null);if(!r.ok||!data?.saved)throw Error(data?.error||'Sign in before saving.');
  status('checkoutStatus889','Your service preferences were saved to your account. No appointment, payment or contact details were saved.');
 }catch(e){status('checkoutStatus889',e.message||'Account save unavailable.');}
});
byId('restoreManualAccount909')?.addEventListener('click',async()=>{
 try{
  if(!catalog)throw Error('Load the current catalogue before restoring.');
  const r=await fetch('/api/client/booking_continuity_v909',{credentials:'same-origin',cache:'no-store'});
  const data=await r.json().catch(()=>null);if(!r.ok||!data?.ok)throw Error(data?.error||'Sign in to restore.');
  const plan=data.plans?.manual;if(!plan)throw Error('No manual service choices found in your account.');
  field('vehicle_size').value=plan.size;
  selected.clear();quoteRequested907.clear();
  const eligible=new Set(eligibleItems().map(x=>x.code));
  const validCodes=new Set((catalog.addons||[]).map(x=>x.code));
  for(const code of plan.payable_codes||[])if(eligible.has(code))selected.add(code);
  for(const code of plan.quote_codes||[])if(validCodes.has(code)&&!selected.has(code))quoteRequested907.add(code);
  drawServices();drawBasket();await refreshAvailability();
  status('checkoutStatus889','Restored selections were rechecked against the current catalogue. Removed ineligible payable items. Confirm all booking details before checkout.');
 }catch(e){status('checkoutStatus889',e.message||'Unable to restore choices.');}
});
