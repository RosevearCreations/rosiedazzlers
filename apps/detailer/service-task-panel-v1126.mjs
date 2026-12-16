import {TASK_PREFIX1126,isTaskNote1126,validateTasks1126,parseTaskRecord1126,progress1126} from '../../assets/detailer-service-tasks-v1126.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function mountTasks1126({host,api,context,onSaved}){
  host.innerHTML='<h3>Booked service tasks</h3><p class="mini">Compare this guide with the original booked scope. Current catalogue descriptions are not historical approval. Do not perform extra or quoted work without authorization.</p><p data-task-status role="status" aria-live="polite">Checking assignment…</p><div class="stack" data-task-list></div><div class="job-actions"><button type="button" class="btn ghost" data-task-load>Reload booked tasks</button><button type="button" class="btn primary" data-task-save disabled>Save private progress</button></div><p class="mini">This record does not approve additional work, change charges, or replace independent quality and completion review.</p>';
  const q=selector=>host.querySelector(selector),status=q('[data-task-status]'),list=q('[data-task-list]'),loadButton=q('[data-task-load]'),saveButton=q('[data-task-save]');
  let key='',scope=null,epoch=0,busy=false,attempted=false,uncertainFeed=null;
  const identity=()=>{const c=context();return c.verified&&c.job?.id&&c.job?.updated_at?String(c.job.id)+'|'+String(c.job.updated_at):'';};
  const writable=()=>!!scope&&!!key&&identity()===key&&!busy&&!scope.plan.holds.length&&['detailing','paused'].includes(scope.stage)&&uncertainFeed===null;
  function controls(){loadButton.disabled=!key||busy||uncertainFeed!==null;saveButton.disabled=!writable();for(const el of list.querySelectorAll('select,input'))el.disabled=!writable();}
  function sync(){
    const next=identity();
    if(next!==key){key=next;epoch++;scope=null;busy=false;attempted=false;uncertainFeed=null;list.innerHTML='';status.textContent=key?'Checking booked service choices…':'Reverify assignment and private feed before continuing.';}
    if(uncertainFeed!==null&&context().feedSequence!==uncertainFeed&&key){uncertainFeed=null;attempted=false;}
    controls();
    if(key&&!attempted&&!busy&&uncertainFeed===null){attempted=true;void load();}
  }
  function render(){
    const records=(Array.isArray(context().updates)?context().updates:[]).filter(row=>row.visibility==='internal'&&row.source_channel==='detailer'&&!['hidden','removed'].includes(row.thread_status)&&row.review_status!=='rejected');
    const currentRecord=records.filter(row=>isTaskNote1126(row.note)).sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''))||String(b.id||'').localeCompare(String(a.id||'')))[0];
    const latest=currentRecord?validateTasks1126(scope.plan,scope.revision,parseTaskRecord1126(currentRecord.note)):null;
    const p=progress1126(latest);
    status.textContent=currentRecord&&!latest?'Latest service checklist does not match this scope. Recheck and record current tasks.':scope.plan.holds.length?scope.plan.holds.join(' ')+' Ask Operations to recover the original signed/accepted scope in Independent detail-quality review. No quote or extra work is authorized.':p.done+' of '+scope.plan.tasks.length+' recorded complete; '+p.blocked+' blocked. Confirm original booked scope before work.'+(scope.plan.recovery_id?' Private Operations scope attestation loaded.':'');
    list.innerHTML=scope.plan.tasks.map((task,i)=>{
      const saved=latest?.items.find(x=>x.id===task.id);
      const options=[['open','Not completed'],['done','Completed'],['blocked','Blocked — explain'],...(task.condition?[['not_applicable','Not applicable — explain']]:[])];
      return '<div class="runtime-card"><strong>'+esc(task.label)+'</strong>'+(task.condition?'<span class="mini">'+esc(task.condition)+'</span>':'')+'<label>Status<select data-state="'+i+'">'+options.map(([v,label])=>'<option value="'+v+'" '+((saved?.state||'open')===v?'selected':'')+'>'+label+'</option>').join('')+'</select></label><label>Exception reason<input maxlength="120" data-reason="'+i+'" value="'+esc(saved?.reason||'')+'" placeholder="Required for blocked or not applicable"/></label></div>';
    }).join('');
    controls();
  }
  async function load(){
    if(!key||busy||uncertainFeed!==null||identity()!==key)return;
    const start=epoch,bookingId=context().job.id;busy=true;scope=null;list.innerHTML='';status.textContent='Checking booked service choices…';controls();
    try{
      const result=await api.requestJson('/api/detailer/service_tasks_v1126',{method:'POST',body:JSON.stringify({booking_id:bookingId})});
      if(start!==epoch||identity()!==key)return;
      if(!result?.ok||!Array.isArray(result.plan?.tasks)||!Array.isArray(result.plan?.holds))throw Error('Original scope unavailable.');
      scope=result;render();
    }catch(error){if(start===epoch)status.textContent='Could not load task scope: '+(error.message||'Reload assigned job.')+' No extra work was authorized.';}
    finally{if(start===epoch){busy=false;controls();}}
  }
  async function save(){
    if(!writable())return;
    const start=epoch,bookingId=context().job.id,original=scope;
    const items=scope.plan.tasks.map((task,i)=>({id:task.id,state:q('[data-state="'+i+'"]').value,reason:q('[data-reason="'+i+'"]').value.trim()}));
    const record=validateTasks1126(scope.plan,scope.revision,{revision:scope.revision,items});
    if(!record){status.textContent='Blocked and conditional omissions need a specific reason. Required tasks cannot be marked not applicable.';return;}
    const note=TASK_PREFIX1126+JSON.stringify(record);
    if(note.length>4000){status.textContent='Shorten exception notes before saving.';return;}
    busy=true;controls();
    try{
      const out=await api.requestJson('/api/detailer/job_note_post',{method:'POST',body:JSON.stringify({booking_id:bookingId,note,audience:'internal',stage:'during',expected_updated_at:original.booking_revision})});
      if(start!==epoch||identity()!==key)return;
      if(!out.update)throw Error('Save receipt unavailable.');
      onSaved(out.update);render();scope=null;status.textContent+=' Private progress saved. Reload before further edits.';
    }catch(error){if(start===epoch){scope=null;list.innerHTML='';uncertainFeed=context().feedSequence;status.textContent=(error.message||'Save outcome unconfirmed.')+' Refresh the private job feed before trying again. No automatic replay.';}}
    finally{if(start===epoch){busy=false;controls();}}
  }
  loadButton.addEventListener('click',load);
  saveButton.addEventListener('click',save);
  return {sync};
}
