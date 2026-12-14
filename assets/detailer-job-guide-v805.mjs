// Build 805: display-only, booking-scoped progress guidance. Server evidence remains authoritative.
export const FIELD_STEPS805 = Object.freeze([
  {key:'onsiteReady',label:'Arrival and safe setup',target:'onsite746Panel',phase:'before'},
  {key:'beforePhoto',label:'Private before photos',target:'prepareBeforePhoto2',phase:'before'},
  {key:'checklist',label:'Service checklist',target:'fieldCheckCondition805',phase:'before'},
  {key:'addons',label:'Approved scope',target:'fieldAddons',phase:'during'},
  {key:'products',label:'Product-use record',target:'fieldProducts',phase:'during'},
  {key:'completion',label:'Completion notes',target:'fieldCompletion',phase:'after'},
  {key:'afterPhoto',label:'Private after photos',target:'prepareAfterPhoto2',phase:'after'}
]);

export function proofCounts805(proof){
  const stages=proof?.stage_counts||proof?.counts||{};
  const count=key=>{
    const value=Number(stages[key]);
    return Number.isSafeInteger(value)&&value>0?value:0;
  };
  return {before:count('arrival'),after:count('final')};
}

export function fieldGuide805({fieldState,stage,assignmentVerified,feedVerified,online,pendingUpload}={}){
  const current=assignmentVerified===true&&feedVerified===true&&online===true&&fieldState?.loaded===true;
  const phase=String(stage||'').toLowerCase();
  const steps=FIELD_STEPS805.map(step=>({
    ...step,
    status:!current?'recheck':fieldState[step.key]===true?'done':
      step.key==='onsiteReady'&&phase!=='arrived'?'review':'open'
  }));
  const complete=steps.filter(step=>step.status==='done').length;
  const missing=steps.filter(step=>step.status==='open');
  const next=steps.find(step=>step.status==='open'&&
    (phase==='arrived'?step.phase==='before':phase==='detailing'||phase==='paused'))||null;
  const pending=Boolean(pendingUpload);
  return {
    current,complete,total:steps.length,steps,pending,
    next:current&&!pending?next:null,
    message:!current?'Evidence needs a fresh, verified job and feed read. No action will be replayed.':
      pending?'An original upload is unresolved. Inspect the existing session before another photo.':
      fieldState.canComplete===true?'Field evidence recorded. Independent quality approval and the server completion gate still apply.':
      missing.length?`${missing.length} field item(s) still need evidence. The server decides when Start or Complete is allowed.`:
      'No missing field items shown. Recheck Operations quality approval before completion.'
  };
}

// V11.24 — evidence coverage is advisory, not a replacement for server start/finish gates.
export const PHOTO_VIEWS1124=Object.freeze({front:'Front',rear:'Rear',driver_side:'Driver side',passenger_side:'Passenger side',dashboard:'Dashboard',footwell:'Driver footwell',seat_bolster:'Seat bolster',cargo:'Cargo area',wheel:'Wheel / tire',damage_detail:'Damage / close-up',other:'Other'});
export function photoGuide1124(feed,stage,{verified=false}={}){
 const before=stage==='arrival',after=stage==='final',rows=Array.isArray(feed?.media)?feed.media:[],events=Array.isArray(feed?.workflow_events)?feed.workflow_events:[];
 if(!verified||(!before&&!after))return {views:[],matched:[],outstanding:[],message:!verified?'Refresh the current assigned job and evidence before planning photos.':'Select Before or After to view matching-angle guidance.'};
 const approved=new Map(rows.filter(row=>row?.id&&row.kind==='photo'&&row.visibility==='internal').map(row=>[row.id,row]));
 const viewsFor=s=>[...new Set(events.filter(e=>{const p=e?.payload,row=approved.get(p?.job_media_id);return e?.event_type==='detailer_original_photo_v747'&&row?.stage===s&&p?.authentic_stage===s&&/^[a-f0-9]{64}$/i.test(p?.original_sha256||'')&&Object.hasOwn(PHOTO_VIEWS1124,p?.capture_details?.viewpoint);}).map(e=>e.payload.capture_details.viewpoint))];
 const views=viewsFor(stage),earlier=viewsFor('arrival'),outstanding=after?earlier.filter(v=>!views.includes(v)):[],matched=after?earlier.filter(v=>views.includes(v)):[];
 return {views,matched,outstanding,message:before?'Choose the safe, service-relevant views for this vehicle; record existing damage separately.':earlier.length?'Match the recorded before angles where safe and applicable.':'No verified labelled before angles; follow approved service scope and ask Operations about gaps.'};
}
export function duplicatePhoto1124(feed,hash,{verified=false}={}){
 if(!verified||!/^([a-f0-9]{64})$/i.test(hash||''))return false;
 return (Array.isArray(feed?.workflow_events)?feed.workflow_events:[]).some(e=>e?.event_type==='detailer_original_photo_v747'&&String(e?.payload?.original_sha256||'').toLowerCase()===hash.toLowerCase()&&e?.payload?.job_media_id);
}
