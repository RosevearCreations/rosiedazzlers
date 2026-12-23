// Manager-only, on-demand booking quality review. No polling or automatic mutation retry.
(function(){'use strict';
  const $=id=>document.getElementById(id),esc=value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  let current=null,busy=false;
  const notice=(message,bad=false)=>{const node=$('quality749AdminStatus');node.textContent=message;node.className=`notice ${bad?'bad':'ok'}`;};
  async function post(payload){
    const r=await fetch('/api/admin/quality_review_v749',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify(payload)});
    const data=await r.json().catch(()=>({}));if(!r.ok||!data.ok)throw Error(data.error||`Review unavailable (${r.status})`);return data;
  }
  function choosePhoto(){
    const issue=current?.summary?.issues?.find(x=>x.id===$('quality749Issue').value);
    const photos=issue?.choices||[];
    const hint=!issue?'Choose an issue first':photos.length?'Select observed correction':'No eligible later photo. Upload private evidence and reload.';
    $('quality749Evidence').innerHTML='<option value="">'+hint+'</option>'+photos.map(x=>
      `<option value="${esc(x.id)}">${esc(x.stage)} · ${esc(new Date(x.created_at).toLocaleString())} · ${esc(x.id.slice(-8))}</option>`).join('');
    $('quality749ResolveNote').value='';
    $('quality749Resolve').disabled=true;
  }
  function render(){
    const s=current?.summary;$('quality749Review').disabled=!s?.submitted||!!s?.review||busy;
    const reworks=s?.issues?.filter(x=>!x.resolved&&['rework','missing_step'].includes(x.kind))||[];
    $('quality749ReviewNote').value='';
    $('quality749Decision').value='needs_rework';
    $('quality749Issue').innerHTML='<option value="">Choose loaded issue</option>'+reworks.map(x=>`<option value="${esc(x.id)}">${esc(x.kind)} · ${esc(x.id)}</option>`).join('');
    if(reworks.length===1)$('quality749Issue').value=reworks[0].id;
    choosePhoto();
    $('quality749Detail').innerHTML=s?`<strong>QC status: ${esc(s.status)}</strong><br><details><summary>Check results and revision</summary><div style="overflow-wrap:anywhere">${esc(s.revision)}</div>${Object.entries(s.checks||{}).map(([phase,items])=>Object.entries(items).map(([key,x])=>`<p>${esc(phase)} · ${esc(key.replaceAll("_"," "))} · ${esc(x.result)} ${esc(x.note)}</p>`).join("")).join("")}</details><br>Private before/after: ${s.photos?.before?'yes':'missing'} / ${s.photos?.after?'yes':'missing'}<br>Missing checks: ${esc(s.missing?.join(', ')||'none')}<br>Open exceptions: ${s.open_issue_count}<br>`+
      (s.issues||[]).map(x=>`<div class="notice ${x.resolved?'ok':'warn'}">${esc(x.kind)} · ${esc(x.id)} · ${x.resolved?'Rework verified':'ON HOLD'}<div>${esc(x.note)}</div></div>`).join('')+
      (s.service_tasks?`<section><h3>Private booked service tasks</h3><p>${esc(s.service_tasks.reason)}</p>${(s.service_tasks.tasks||[]).map(task=>`<div><strong>${esc(task.label)}</strong> · ${esc(task.state)} ${task.reason?'— '+esc(task.reason):''}</div>`).join('')}<label><input id="quality1126Confirm" type="checkbox"> I independently checked the actual booked agreement and any conditional omissions.</label><label>Original agreement reference <input id="quality1126Reference" maxlength="350" placeholder="Reference to the original scope evidence"></label></section>`:'')+
      (current?.scope_recovery?.eligible?`<section><h3>Recover original booked task scope</h3><p>Use only the actual original work order or accepted booking evidence. Do not add quoted or unapproved work. This changes the private checklist guide only: no payment, price, consent or booking change is made.</p><label>Original agreement reference <input id="scope1126Ref" maxlength="350"></label><label>Original tasks, one per line. Optional condition after | <textarea id="scope1126Tasks" rows="5" maxlength="3000"></textarea></label><label><input type="checkbox" id="scope1126Attest"> I checked the original evidence and confirm these are the actually agreed tasks.</label><button class="btn ghost" type="button" id="scope1126Save">Record recovered scope</button></section>`:'')+
      (s.submitted?`<p>Submitted ${esc(s.submitted.at)} by staff ID ${esc(s.submitted.staff_user_id)}.</p>`:'No current staff submission.')+
      (s.review?`<p>Independent review: ${esc(s.review.decision)} — ${esc(s.review.note)}</p>`:''):'No booking quality source loaded.';
    $('scope1126Save')?.addEventListener('click',recoverScope1126);
  }
  async function recoverScope1126(){
    if(busy||!current?.scope_recovery?.eligible)return;
    const reference=$('scope1126Ref')?.value.trim()||'',confirmed_original_scope=$('scope1126Attest')?.checked===true;
    const tasks=($('scope1126Tasks')?.value||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{const [label,...condition]=line.split('|');return {label:label.trim(),condition:condition.join('|').trim()};});
    if(!confirmed_original_scope||reference.length<12||!tasks.length||tasks.length>24)return notice('Confirm an actual agreement, provide its reference, and enter 1–24 original agreed tasks.',true);
    if(!confirm('Record this as a private original-scope attestation? Existing task progress and approvals must be refreshed. No extra work, customer signature or price change is authorized.'))return;
    const scope=current.scope_recovery,s=current.summary;
    lock(true);
    try{await post({action:'recover_scope',booking_id:current.booking_id,expected_revision:s.revision,expected_booking_revision:scope.booking_revision,expected_selection_revision:scope.selection_revision,reference,tasks,confirmed_original_scope,operation_id:crypto.randomUUID()});notice('Private scope recovery recorded. Reload the assigned job and save current task progress.');lock(false);await load();}
    catch(e){notice(e.message+' Reload the original source before retrying.',true);}
    finally{if(busy){current=null;lock(false);render();}}
  }
  function lock(value){
    busy=value;
    for(const id of ['quality749BookingId','quality749Load','quality749Review','quality749Resolve','scope1126Save']){
      if($(id))$(id).disabled=value;
    }
  }
  async function load(){
    if(busy)return;const id=$('quality749BookingId').value.trim();if(!id)return notice('Enter a valid booking UUID.',true);lock(true);try{
    const data=await post({action:'load',booking_id:id});current=data;notice('Current private quality source reconciled. No mutation was made.');
  }catch(e){current=null;notice(e.message,true);}finally{lock(false);render();}}
  async function queue(){try{const data=await post({action:'queue'});$('quality749QueueList').innerHTML=(data.queue||[]).map(x=>`<button type="button" class="btn ghost" data-qc-booking="${esc(x.booking_id)}">${esc(x.booking_id)} · ${esc(x.staff_name)} · ${x.reviewed?'reviewed':'PENDING'}</button>`).join('')||'No review submissions yet.';
    $('quality749QueueList').querySelectorAll('[data-qc-booking]').forEach(b=>b.addEventListener('click',()=>{if(busy)return;$('quality749BookingId').value=b.dataset.qcBooking;void load();}));
    notice(`Loaded ${data.queue?.length||0} bounded quality submissions. Damage/claim exceptions remain private.`);
  }catch(e){notice(e.message,true);}}
  async function review(){if(busy)return;const s=current?.summary;if(!s?.submitted||s.review)return;
    const decision=$('quality749Decision').value,note=$('quality749ReviewNote').value.trim();
    const confirm_booked_scope=$('quality1126Confirm')?.checked===true,scope_reference=$('quality1126Reference')?.value.trim()||'';
    if(decision==='accepted'&&s.service_tasks&&(!s.service_tasks.ready||!confirm_booked_scope||scope_reference.length<12))return notice('Confirm the actual original agreement and omissions, with a specific source reference.',true);
    if(!confirm(`Record ${decision.replaceAll('_',' ')} for this exact quality revision? This does not sign for the customer or settle any claim.`))return;
    lock(true);try{await post({action:'review',booking_id:current.booking_id,expected_revision:s.revision,submission_id:s.submitted.id,decision,note,confirm_booked_scope,scope_reference});notice('Independent decision recorded. Reloading source.');lock(false);await load();}
    catch(e){current=null;lock(false);render();notice(`${e.message} Reload to verify before any retry.`,true);}}
  async function resolve(){if(busy)return;const s=current?.summary;if(!s)return;
    const issue_id=$('quality749Issue').value,evidence_id=$('quality749Evidence').value.trim(),note=$('quality749ResolveNote').value.trim();
    if(!confirm('Verify only observed rework using genuine private job evidence? Damage, disputes, claims and refunds will remain held.'))return;
    lock(true);try{await post({action:'resolve',booking_id:current.booking_id,expected_revision:s.revision,issue_id,evidence_id,note,operation_id:crypto.randomUUID()});notice('Independent rework verification recorded. Reloading source.');lock(false);await load();}
    catch(e){current=null;lock(false);render();notice(`${e.message} Reload source; do not create duplicate resolution.`,true);}}
  $('quality749BookingId')?.addEventListener('input',()=>{current=null;render();});
  $('quality749Issue')?.addEventListener('change',choosePhoto);
  $('quality749Evidence')?.addEventListener('change',()=>{
    $('quality749Resolve').disabled=busy||!$('quality749Evidence').value;
  });
  $('quality749Queue')?.addEventListener('click',queue);$('quality749Load')?.addEventListener('click',load);
  $('quality749Review')?.addEventListener('click',review);$('quality749Resolve')?.addEventListener('click',resolve);
})();
