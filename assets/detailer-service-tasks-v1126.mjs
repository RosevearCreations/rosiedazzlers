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
