// V11.26: derive a field task guide from persisted booking selections, not browser pricing.
// The current catalogue is a guide, not proof of a historical agreement.
export const TASK_PREFIX1126='[SERVICE TASKS V11.26] ';
export const isTaskNote1126=note=>typeof note==='string'&&note.trimStart().startsWith(TASK_PREFIX1126.trim());
const text=v=>typeof v==='string'?v.trim():'';
export function buildTasks1126(booking,catalog){
  const packageCode=text(booking?.package_code);
  const tasks=[],holds=[];
  const add=(id,label,condition='')=>{
    if(!label||label.length>180||tasks.some(t=>t.id===id)||tasks.length>=24){holds.push('Service task catalogue needs Operations review.');return;}
    tasks.push({id,label,condition:condition.slice(0,180)});
  };
  if(packageCode!=='ala_carte'){
    const pkg=catalog?.package_map?.[packageCode];
    if(!pkg||!Array.isArray(pkg.included_services)||!pkg.included_services.length)holds.push('Package scope is unavailable; confirm the original agreement with Operations.');
    else pkg.included_services.forEach((row,i)=>add('package:'+i,text(row?.name),text(row?.optional_condition_note)));
  }
  const addons=booking?.addons;
  if(!Array.isArray(addons))holds.push('Stored additional-service selection is unavailable; confirm scope with Operations.');
  else {
    const seen=new Set();
    for(const row of addons){
      const code=text(row?.code),label=text(row?.label);
      if(!/^[a-z0-9_-]{2,80}$/.test(code)||seen.has(code)){holds.push('An additional-service record requires Operations review.');continue;}
      seen.add(code);
      if(row.quote_required!==false||!Number.isSafeInteger(row.cents)||row.cents<0||!label){
        holds.push('Confirm quoted or incomplete additional service with Operations: '+(label||code).slice(0,180));continue;
      }
      add('addon:'+code,label);
    }
  }
  if(!tasks.length)holds.push('No task scope could be established.');
  return {package_code:packageCode,tasks,holds:[...new Set(holds)],historical_scope_verified:false};
}
export async function taskRevision1126(plan){
  const bytes=new TextEncoder().encode(JSON.stringify(plan));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
}
export function validateTasks1126(plan,revision,record){
  if(!record||record.revision!==revision||!Array.isArray(record.items)||record.items.length!==plan.tasks.length||plan.holds.length)return null;
  const items=[];
  for(const task of plan.tasks){
    const matches=record.items.filter(x=>x?.id===task.id);
    if(matches.length!==1)return null;
    const item=matches[0],state=item.state,reason=text(item.reason);
    if(!['open','done','blocked','not_applicable'].includes(state)||reason.length>120)return null;
    if(state==='not_applicable'&&(!task.condition||reason.length<8))return null;
    if(state==='blocked'&&reason.length<8)return null;
    items.push({id:task.id,state,reason});
  }
  return {revision,items};
}
export function parseTaskRecord1126(note){
  if(typeof note!=='string'||!note.startsWith(TASK_PREFIX1126)||note.length>4000)return null;
  try{return JSON.parse(note.slice(TASK_PREFIX1126.length));}catch{return null;}
}
export function progress1126(record){
  const items=record?.items||[];
  return {total:items.length,done:items.filter(x=>x.state==='done'||x.state==='not_applicable').length,blocked:items.filter(x=>x.state==='blocked').length};
}

// Persist the exact server-derived plan alongside each progress record.
// This is a reviewed current guide, not a claim of historical customer consent.
export async function selectionRevision1126(booking){
  return taskRevision1126({package_code:booking?.package_code??null,addons:booking?.addons??null});
}
export function encodeTaskReceipt1126(scope,input){
  const record=validateTasks1126(scope.plan,scope.revision,input);
  if(!record||!scope.selection_revision)return null;
  const note=TASK_PREFIX1126+JSON.stringify({...record,plan:scope.plan,selection_revision:scope.selection_revision});
  return note.length<=4000?note:null;
}
export async function taskQualityEvidence1126(row,booking,recoveryId=null){
  if(!row)return null;
  const invalid={enrolled:true,ready:false,id:row.id||null,author_id:row.staff_user_id||null,revision:await taskRevision1126({id:row.id,note:row.note,selection_revision:await selectionRevision1126(booking),recoveryId,visibility:row.visibility,thread_status:row.thread_status,review_status:row.review_status}),reason:'Private service checklist is missing, changed, or invalid. Record the current scope again.',tasks:[]};
  const parsed=parseTaskRecord1126(row.note),plan=parsed?.plan;
  if(!row.id||!row.staff_user_id||row.visibility!=='internal'||row.source_channel!=='detailer'||!['not_required','approved'].includes(row.review_status)||['hidden','removed'].includes(row.thread_status)||!plan||!Array.isArray(plan.tasks)||!Array.isArray(plan.holds)||plan.historical_scope_verified!==false||(plan.recovery_id||null)!==recoveryId||parsed.selection_revision!==await selectionRevision1126(booking)||parsed.revision!==await taskRevision1126(plan))return invalid;
  const record=validateTasks1126(plan,parsed.revision,parsed);
  if(!record)return invalid;
  const tasks=plan.tasks.map(task=>({...task,...record.items.find(item=>item.id===task.id)}));
  const ready=tasks.every(task=>['done','not_applicable'].includes(task.state));
  return {...invalid,ready,tasks,reason:ready?'Independent supervisor must confirm original booked scope and all conditional omissions.':'Complete or resolve every blocked service task before quality submission.'};
}

export function requiresTaskEnrollment1126(booking){
  const stage=String(booking?.current_workflow_stage||'').toLowerCase(),job=String(booking?.job_status||'').toLowerCase(),status=String(booking?.status||'').toLowerCase();
  if(['completed','cancelled','canceled'].includes(status)||['completed','cancelled','canceled'].includes(job)||['completed','awaiting_payment','cancelled','canceled'].includes(stage))return false;
  return ['arrived','detailing','paused','in_progress'].includes(stage)||job==='in_progress';
}
export const TASK_SCOPE_EVENT1126='detail_service_scope_recovered_v1126';
export function recoveredPlan1126(payload,booking,selection,id){
  if(!id||!payload?.actor_id||payload.selection_revision!==selection||payload.confirmed_original_scope!==true||typeof payload.reference!=='string'||payload.reference.trim().length<12||!Array.isArray(payload.tasks)||!payload.tasks.length||payload.tasks.length>24)return null;
  const tasks=[];
  for(const [i,task] of payload.tasks.entries()){
    const label=text(task?.label),condition=text(task?.condition);
    if(!label||label.length>120||condition.length>120||tasks.some(t=>t.label.toLowerCase()===label.toLowerCase()))return null;
    tasks.push({id:'recovered:'+i,label,condition});
  }
  return {package_code:text(booking?.package_code),tasks,holds:[],historical_scope_verified:false,recovery_id:id};
}
export async function missingTaskEvidence1126(booking,recoveryId=null){
  return {enrolled:false,required:true,ready:false,id:null,author_id:null,revision:await taskRevision1126({selection:await selectionRevision1126(booking),recoveryId}),reason:'Active job requires a private booked-service checklist. Use the assigned job to record tasks; if the scope cannot be established, Operations must recover it from the actual original agreement.',tasks:[]};
}
