// Historical Build 264 live bundle token: /apps/detailer/live-job-module.js?v=20260825build264
// Build 271 — Detailer Mobile App shell with role/module ceiling, deep-link job selection and cached runtime flags.
// Build 369 — Canonical pre-visit job readiness is loaded on demand from jobsite_intake; no background polling.
// Build 383 — Before-service and completion actions fail closed on booking-scoped field evidence.
// Acceptance rule: no eligible active job = zero recurring live-job network activity.
(function bootDetailerApp(globalScope){
  'use strict';
  const core=globalScope.RosieAppCore||{};
  const api=core.ApiClient;
  const policy=core.RuntimePolicy;
  const loader=core.ModuleLoader;
  const resolver=core.ModuleResolver;
  const $=(id)=>document.getElementById(id);
  const esc=(v)=>String(v??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const requestedJobId=String(new URLSearchParams(location.search).get('job')||'').trim();
  const requestedMessages=location.hash==='#liveJobHost';
  let actor=null,jobs=[],selected=null,liveModule=null,liveModuleMount805=null,currentPolicy=null,deepLinkHandled=false;
  let mobile745=null,mobile895=null,boardFilter='today',reconciliationRequired=true,wasDisconnected=false,continuityEpoch=0;
  let actionBusy895=false,pendingOutcome895=null,recoveryMessage895='';
  let readiness={jobId:null,state:'idle',intake:null,error:''};
  let readinessRequest=0;
  let workspaceLoading=false;
  let fieldGate={jobId:null,loaded:false,canStart:false,canComplete:false};
  let shift748={jobId:null,loaded:false,summary:null,receipt:null,pending:null,busy:false,message:'Load the assigned job clock before recording a punch.'};
  let quality749={jobId:null,loaded:false,summary:null,pending:null,busy:false,message:'Load the assigned job quality source.'};
  const QC_ITEMS749={before:[['existing_condition','Existing condition documented'],['agreed_scope','Agreed service scope'],['worksite_safety','Safe work area']],after:[['exterior_finish','Exterior finish'],['interior_finish','Interior finish'],['final_walkaround','Final customer handoff walkaround']]};
  function resetQuality749(jobId){quality749={jobId,loaded:false,summary:null,pending:null,busy:false,message:'Load current quality checks and original media evidence.'};renderQuality749();}
  function renderQuality749(){
    const node=$('quality749Status');if(!node)return;
    const ready=!!selected&&continuityVerified()&&quality749.loaded&&quality749.jobId===String(selected.id)&&!quality749.busy;
    const s=quality749.summary;
    node.textContent=quality749.message;node.className=`notice ${ready?'ok':'warn'}`;
    const checks=s?.checks||{};
    $('quality749Summary').innerHTML=s?`<strong>Status:</strong> ${esc(s.status)} · Before photo ${s.photos?.before?'verified':'missing'} · After photo ${s.photos?.after?'verified':'missing'}<br>`+
      Object.entries(QC_ITEMS749).map(([phase,items])=>`<strong>${phase==='before'?'Before':'After'}:</strong> ${items.map(([key,name])=>`${esc(name)} (${esc(checks[phase]?.[key]?.result||'missing')})`).join(' · ')}`).join('<br>')+
      `<br><strong>Open exceptions:</strong> ${s.open_issue_count} · ${esc(s.missing?.join(', ')||'No missing items')}`+
      (s.issues?.length?`<div class="notice warn">${s.issues.map(x=>`${esc(x.kind)} ${esc(x.id)} — ${x.resolved?'rework verified':'ON HOLD'}`).join('<br>')}</div>`:'')+
      (s.review?`<div class="mini">Manager decision: ${esc(s.review.decision)} — ${esc(s.review.note)}. This is not a customer sign-off.</div>`:''):'No quality source loaded.';
    $('quality749Save').disabled=!ready||!!quality749.pending||!!s?.approved;
    $('quality749Raise').disabled=!ready||!!quality749.pending;
    $('quality749Submit').disabled=!ready||!!quality749.pending||!s?.source_ready||s?.submitted?.revision===s?.revision;
    $('quality749Retry').disabled=!ready||!quality749.pending||quality749.pending.expected_revision!==s?.revision;
    $('quality749Reload').disabled=!selected||!continuityVerified()||quality749.busy;
    updateActionButtons();
  }
  function quality749PhaseOptions(){
    const phase=$('quality749Phase').value;
    $('quality749Item').innerHTML=(QC_ITEMS749[phase]||[]).map(([id,label])=>`<option value="${esc(id)}">${esc(label)}</option>`).join('');
  }
  async function loadQuality749(){
    const id=String(selected?.id||'');if(!id||!continuityVerified())return;
    quality749.busy=true;quality749.message='Reading original check, exception, media and manager review receipts…';renderQuality749();
    try{
      const out=await api.requestJson('/api/detailer/quality_v749',{method:'POST',body:JSON.stringify({action:'load',booking_id:id})});
      if(String(selected?.id||'')!==id)return;
      quality749.summary=out.summary;quality749.loaded=true;
      if(quality749.pending&&out.summary?.receipt_ids?.includes(quality749.pending.operation_id))quality749.pending=null;
      quality749.message=quality749.pending?'A quality operation had an uncertain outcome. Inspect the source, then retry the SAME operation manually only if the revision still matches.':'Original quality source loaded. Check each pre/post item before submitting.';
    }catch(error){quality749.loaded=false;quality749.message=`Quality source unavailable: ${error.message}. No action was replayed.`;}
    finally{quality749.busy=false;renderQuality749();}
  }
  async function sendQuality749(action,payload,{retry=false}={}){
    if(!selected||!continuityVerified()||!quality749.loaded||quality749.busy)return;
    const id=String(selected.id),s=quality749.summary;
    if(!retry){if(quality749.pending)return;quality749.pending={operation_id:crypto.randomUUID(),action,payload,expected_revision:s.revision};}
    const pending=quality749.pending;
    if(!pending||pending.expected_revision!==s.revision)return;
    quality749.busy=true;quality749.message=`Saving ${pending.action} with the original operation ID…`;renderQuality749();
    try{
      const out=await api.requestJson('/api/detailer/quality_v749',{method:'POST',body:JSON.stringify({booking_id:id,action:pending.action,...pending.payload,operation_id:pending.operation_id,expected_revision:pending.expected_revision})});
      if(String(selected?.id||'')!==id)return;
      quality749.summary=out.summary;quality749.loaded=true;quality749.pending=null;
      quality749.message=out.already_saved?'The original quality receipt is confirmed; no duplicate saved.':'Saved to the private booking quality history. No customer notice or sign-off sent.';
    }catch(error){quality749.loaded=false;quality749.message=`${error.message} Reload and reconcile before any manual retry; do not create another operation.`;}
    finally{quality749.busy=false;renderQuality749();}
  }
  async function submitQuality749(){
    const s=quality749.summary;if(!selected||!continuityVerified()||!quality749.loaded||quality749.busy||!s?.source_ready||quality749.pending)return;
    if(!confirm('Submit the private, source-linked pre/post quality packet for independent manager review? This does not sign for the customer, send a notification or close a claim.'))return;
    quality749.busy=true;renderQuality749();
    try{await api.requestJson('/api/detailer/quality_v749',{method:'POST',body:JSON.stringify({booking_id:selected.id,action:'submit',expected_revision:s.revision})});quality749.message='Submitted for independent manager review.';}
    catch(error){quality749.message=`Submission unconfirmed: ${error.message}. Reload before any retry.`;}
    finally{quality749.busy=false;await loadQuality749();}
  }
  const shiftPendingKey748=id=>`rosie:shift-punch-v748:${id}`;
  function storeShiftPending748(){try{if(shift748.pending)sessionStorage.setItem(shiftPendingKey748(shift748.jobId),JSON.stringify(shift748.pending));else sessionStorage.removeItem(shiftPendingKey748(shift748.jobId));}catch{}}
  function restoreShiftPending748(id){try{return JSON.parse(sessionStorage.getItem(shiftPendingKey748(id))||'null');}catch{return null;}}
  function resetShift748(jobId){shift748={jobId,loaded:false,summary:null,receipt:null,pending:jobId?restoreShiftPending748(jobId):null,busy:false,message:'Load the current job clock before recording any shift event.'};renderShift748();}
  function renderShift748(){
    const node=$('shift748Status');if(!node)return;
    const safe=!!selected&&continuityVerified()&&shift748.loaded&&shift748.jobId===String(selected.id)&&!shift748.busy;
    const summary=shift748.summary;
    node.textContent=shift748.message;node.className=`notice ${safe?'ok':'warn'}`;
    const num=value=>Number(value||0).toFixed(1);
    $('shift748Summary').innerHTML=summary?`<strong>Shift state:</strong> ${esc(summary.state)} · ${summary.shift_count} recorded shift(s)<br>Service ${num(summary.totals?.work_minutes)} min · Travel ${num(summary.totals?.travel_minutes)} min · Breaks ${num(summary.totals?.break_minutes)} min · Total clocked ${num(summary.totals?.shift_minutes)} min<br><strong>Candidate work + travel:</strong> ${num(summary.paid_candidate_minutes)} min <em>(not payroll approved)</em>${(summary.issues||[]).length?`<div class="notice warn">${summary.issues.map(esc).join(' · ')}</div>`:''}`:'No verified clock source loaded.';
    document.querySelectorAll('[data-shift-punch]').forEach(button=>{button.disabled=!safe||!!shift748.pending||!(summary?.next_actions||[]).includes(button.dataset.shiftPunch);});
    $('shift748Reload').disabled=!selected||shift748.busy||!continuityVerified();
    $('shift748Retry').disabled=!safe||!shift748.pending||shift748.pending.expected_revision!==summary?.revision;
    const receipt=shift748.receipt||{},alreadySubmitted=receipt.submission?.revision===summary?.revision;
    $('shift748Submit').disabled=!safe||!!shift748.pending||!summary?.ready_to_submit||alreadySubmitted;
    $('shift748Receipt').textContent=receipt.submission?`Submitted ${new Date(receipt.submission.created_at).toLocaleString('en-CA')}. ${receipt.review?`Independent review: ${receipt.review.decision} — ${receipt.review.note}`:'Operations review pending.'} No payroll was posted.`:'No submitted shift reconciliation yet; clock punches and payroll are separate.';
  }
  async function loadShift748(){
    const id=String(selected?.id||'');if(!id||!continuityVerified())return;
    shift748.busy=true;shift748.message='Reading this staff member’s current shift events and reconciliation receipts…';renderShift748();
    try{
      const result=await api.requestJson('/api/detailer/shift_v748',{method:'POST',body:JSON.stringify({action:'load',booking_id:id})});
      if(String(selected?.id||'')!==id)return;
      shift748.summary=result.summary;shift748.receipt=result.receipt;shift748.loaded=true;
      if(shift748.pending&&result.summary?.timeline?.some(item=>item.id===shift748.pending.operation_id)){shift748.pending=null;storeShiftPending748();}
      shift748.message=shift748.pending?'A punch had an uncertain outcome. Inspect the source list, then manually retry the SAME operation only if the revision is unchanged.':
        'Clock history loaded and reconciled. Only the next valid punch is enabled.';
    }catch(error){shift748.loaded=false;shift748.message=`Clock unavailable: ${error.message}. No automatic retry; reload when the source is available.`;}
    finally{shift748.busy=false;renderShift748();}
  }
  async function punchShift748(punch,{retry=false}={}){
    if(!selected||!continuityVerified()||!shift748.loaded||shift748.busy)return;
    const summary=shift748.summary;
    if(!summary)return;
    if(retry){if(!shift748.pending||shift748.pending.punch!==punch||shift748.pending.expected_revision!==summary.revision)return;}
    else{
      if(shift748.pending||!summary.next_actions.includes(punch))return;
      shift748.pending={operation_id:crypto.randomUUID(),punch,expected_revision:summary.revision};storeShiftPending748();
    }
    const pending={...shift748.pending},id=String(selected.id);
    shift748.busy=true;shift748.message=`Recording ${punch.replaceAll('_',' ')}…`;renderShift748();
    try{
      const result=await api.requestJson('/api/detailer/shift_v748',{method:'POST',body:JSON.stringify({action:'punch',booking_id:id,punch,operation_id:pending.operation_id,expected_revision:pending.expected_revision,note:$('shift748Note').value.trim()})});
      if(String(selected?.id||'')!==id)return;
      shift748.summary=result.summary;shift748.receipt=result.receipt||shift748.receipt;shift748.loaded=true;shift748.pending=null;storeShiftPending748();$('shift748Note').value='';
      shift748.message=result.already_saved?'Original punch was already present. Confirmed without duplicating it.':`${punch.replaceAll('_',' ')} saved on the authoritative job clock. No payroll posted.`;
    }catch(error){shift748.message=`${error.message} Reload to reconcile before using the same-operation manual retry. Do not create another punch.`;shift748.loaded=false;}
    finally{shift748.busy=false;renderShift748();}
  }
  async function submitShift748(){
    if(!selected||!continuityVerified()||!shift748.loaded||!shift748.summary?.ready_to_submit||shift748.pending||shift748.busy)return;
    const id=String(selected.id),expected_revision=shift748.summary.revision;
    if(!confirm('Submit this closed shift for independent Operations review? This does not add pay, post payroll, or approve missed punches.'))return;
    shift748.busy=true;shift748.message='Submitting exact shift source revision for review…';renderShift748();
    try{await api.requestJson('/api/detailer/shift_v748',{method:'POST',body:JSON.stringify({action:'submit',booking_id:id,expected_revision})});shift748.message='Shift submitted for independent review; payroll remains separate.';}
    catch(error){shift748.message=`Submission unconfirmed: ${error.message}. Reload the audit before trying again.`;}
    finally{shift748.busy=false;await loadShift748();}
  }

  function continuityVerified(){return !reconciliationRequired && navigator.onLine!==false && document.body.dataset.build745Sync==='verified';}
  function continuityState(verified,message){
    reconciliationRequired=!verified;
    document.body.dataset.build745Sync=verified?'verified':'review_required';
    const node=$('build745ContinuityStatus');
    if(node){node.className=`notice ${verified?'ok':'warn'}`;node.textContent=message||(
      verified?'Assignment and job revision verified.':'Snapshot only. Reconnect and manually refresh before any action.');}
    liveModule?.setVisibility?.(verified&&!document.hidden);
    renderShift748();
    renderQuality749();
    updateActionButtons();
  }

  function renderActionRecovery895(message=''){
    if(message)recoveryMessage895=message;
    const node=$('action895RecoveryStatus'),button=$('action895Acknowledge');
    if(node)node.textContent=!pendingOutcome895?
      'No unresolved workflow actions in this tab. Only live server evidence confirms completed work.':
      pendingOutcome895.reconciled?
        recoveryMessage895+' After reviewing the current source evidence, acknowledge to continue; no action will run automatically.':
        'A job action may have an uncertain result. Tap Refresh & reconcile jobs; do not press the action again before reviewing the live record.';
    if(button)button.disabled=!pendingOutcome895?.reconciled||!continuityVerified();
  }
  function status(message,type=''){
    const box=$('appStatus');
    box.hidden=!message;
    box.className=`notice ${type}`.trim();
    box.setAttribute('role',type==='bad'?'alert':'status');
    box.setAttribute('aria-live',type==='bad'?'assertive':'polite');
    box.textContent=message||'';
    if(type==='bad'&&message)box.focus({preventScroll:true});
  }
  function setWorkspaceBusy(busy){
    workspaceLoading=busy===true;
    const list=$('jobsList');
    if(list)list.setAttribute('aria-busy',workspaceLoading?'true':'false');
    for(const id of ['refreshJobs','mobileRefreshJobs']){
      const button=$(id);
      if(!button)continue;
      button.disabled=workspaceLoading;
      button.setAttribute('aria-busy',workspaceLoading?'true':'false');
    }
  }
  function modeLabel(mode){return mode==='live'?'LIVE JOB':mode==='ready'?'READY / STANDBY':'IDLE';}
  function jobStage(job){return policy.stage(job)||'pending';}
  function readinessValue(value){return value===true?'Confirmed':value===false?'Not confirmed':'Not recorded';}
  function readinessLine(label,value){return `<div class="mini"><strong>${esc(label)}:</strong> ${esc(readinessValue(value))}</div>`;}
  function readinessNote(label,value){const text=String(value??'').trim();return `<div class="mini"><strong>${esc(label)}:</strong> ${esc(text||'Not provided')}</div>`;}
  function renderReadinessCard(){
    if(!selected)return '';
    const serviceRule='<div class="notice"><strong>Service setup rule</strong><div class="mini">Rosie supplies normal detailing water and power. The customer provides an appropriate safe, private/permitted work area; unusual property, runoff, access or utility restrictions must be reviewed before dispatch.</div></div>';
    if(readiness.jobId!==String(selected.id)||readiness.state==='idle')return `<section class="panel" aria-label="Pre-visit site readiness"><strong>1–2. Arrival/readiness & keys/access</strong><div class="mini">Readiness has not been loaded for this job.</div>${serviceRule}</section>`;
    if(readiness.state==='loading')return `<section class="panel" aria-label="Pre-visit site readiness"><strong>1–2. Arrival/readiness & keys/access</strong><div class="mini">Loading the current staff-authorized job-site intake…</div>${serviceRule}</section>`;
    if(readiness.state==='error')return `<section class="panel" aria-label="Pre-visit site readiness"><strong>1–2. Arrival/readiness & keys/access</strong><div class="notice bad">${esc(readiness.error||'Job-site intake could not be loaded.')} No automatic retry was started. Use Refresh assigned jobs or reselect the job to try again.</div>${serviceRule}</section>`;
    const intake=readiness.intake;
    if(!intake)return `<section class="panel" aria-label="Pre-visit site readiness"><strong>1–2. Arrival/readiness & keys/access</strong><div class="notice warn">No job-site intake is recorded. Before dispatch, confirm the work area, vehicle access, key handoff, weather/site concerns and special notes.</div>${serviceRule}</section>`;
    const completion=String(intake.intake_complete??'').trim();
    return `<section class="panel" aria-label="Pre-visit site readiness"><strong>1–2. Arrival/readiness & keys/access</strong>`+
      `<div class="mini"><strong>Intake status:</strong> ${esc(completion||'Not marked complete')}</div>`+
      readinessLine('Safe work area / vehicle access',intake.vehicle_accessible_and_safe)+
      readinessLine('Keys collected',intake.keys_collected)+
      readinessLine('Key handoff acknowledged',intake.keys_handed_over_acknowledged)+
      readinessLine('Owner present for visual inspection',intake.owner_present_for_visual_inspection)+
      readinessLine('Inspection acknowledged',intake.inspection_acknowledged)+
      readinessLine('Existing condition acknowledged',intake.existing_condition_acknowledged)+
      readinessNote('Existing damage / condition concerns',intake.existing_damage_notes)+
      readinessNote('Weather / site concerns',intake.site_weather_notes)+
      readinessNote('Customer special notes',intake.owner_notes)+
      readinessNote('Detailer pre-job notes',intake.detailer_pre_job_notes)+
      serviceRule+'</section>';
  }
  function renderRuntime(){
    currentPolicy=policy.deriveDetailer({jobs,selectedJob:selected,documentVisible:!document.hidden});
    $('runtimeMode').textContent=modeLabel(currentPolicy.mode);
    $('runtimeMode').className=`mode-${currentPolicy.mode}`;
    $('monitorState').textContent='OFF';
    $('runtimeReason').textContent=currentPolicy.mode==='idle'?'No assigned/open job. All live-job logic is asleep.':currentPolicy.mode==='ready'?'Assigned work exists, but no job is open. No live monitoring is running.':'An open job is selected. Live tools are available on demand; no polling interval is running.';
    if(currentPolicy.may_load_live_module&&continuityVerified()) ensureLiveModule(); else sleepLiveModule();
  }
  function renderJobs(){
    const daySummary=$('today1122Summary');
    const todayInfo=mobile745?.detailerToday1122(jobs,{verified:continuityVerified()});
    if(daySummary&&todayInfo)daySummary.textContent=todayInfo.message;
    $('jobCount').textContent=`${jobs.length} job${jobs.length===1?'':'s'}`;
    const host=$('jobsList');
    if(!jobs.length){const count=$('build745VisibleCount');if(count)count.textContent='0 shown · schedule order, not route navigation';host.innerHTML='<div class="idle-panel"><strong>No current assigned work.</strong><p class="mini">The Detailer App is idle. It will not monitor progress, photos, inventory, or live customer status in the background.</p></div>';return;}
    const board=mobile745?.mobileBoardGroups745(jobs,{filter:boardFilter})||{groups:[{date:'',label:'Assigned jobs',jobs}],total:jobs.length};
    const count=$('build745VisibleCount');if(count)count.textContent=`${board.total} shown · schedule order, not route navigation`;
    host.innerHTML=board.groups.length?board.groups.map(group=>
      `<section class="build745-day" aria-label="${esc(group.label)}"><h3 class="build745-day-label">${esc(group.label)} · ${group.jobs.length} job${group.jobs.length===1?'':'s'}</h3>`+
      group.jobs.map((job)=>`<button class="panel job-button" type="button" data-job-id="${esc(job.id)}" data-service-date="${esc(job.service_date)}" aria-current="${selected?.id===job.id?'true':'false'}"><strong>${esc(job.package_code||'Detailing')} · ${esc(job.vehicle_size||'Vehicle to confirm')}</strong><span class="mini">${esc(job.start_slot||'Time to confirm')} · ${esc(job.package_code||'Detailing')} · ${esc(job.service_area_municipality||job.city||job.service_area||'Area to verify')}</span><span class="mini">${esc(mobile745?.detailerNext1122(job,{verified:continuityVerified()})||'Refresh to verify job')}</span></button>`).join('')+'</section>'
    ).join(''):'<div class="idle-panel"><strong>No assigned jobs in this view.</strong><p class="mini">Change the day filter or refresh your authorized jobs. No bookings were changed.</p></div>';
    host.querySelectorAll('[data-job-id]').forEach((button)=>button.addEventListener('click',()=>selectJob(button.dataset.jobId)));
  }
  function allowedActions(){
    const stage=jobStage(selected);
    return {stage,allowed:new Set(selected?mobile745?.MOBILE_STAGE_ACTIONS745[stage]||[]:[])};
  }
  function updateActionButtons(){
    const {stage,allowed}=allowedActions();
    const gateCurrent=selected&&fieldGate.jobId===String(selected.id)&&fieldGate.loaded===true;
    document.querySelectorAll('[data-job-action]').forEach((button)=>{
      const action=button.dataset.jobAction;
      let enabled=!!selected&&allowed.has(action)&&continuityVerified()&&!actionBusy895&&!pendingOutcome895;
      let reason='';
      if(!continuityVerified())reason='Disconnected or stale. Refresh assigned jobs after reconnecting; actions will not replay.';
      if(actionBusy895)reason='Another job action is already being checked or sent.';
      if(pendingOutcome895)reason='Refresh and review the uncertain result, then acknowledge before taking another action.';
      if(action==='start'&&stage==='arrived'&&(!gateCurrent||fieldGate.canStart!==true)){enabled=false;reason='Audited onsite review, customer acknowledgements, arrival photo and saved checklist are required before Start job.';}
      if(action==='complete'&&['detailing','paused'].includes(stage)&&(!gateCurrent||fieldGate.canComplete!==true)){enabled=false;reason='Complete all Build 383 field evidence, including after photos, before completing the job.';}
      if(action==='complete'&&['detailing','paused'].includes(stage)&&(!quality749.loaded||quality749.jobId!==String(selected.id)||quality749.summary?.approved!==true)){enabled=false;reason='Independent Build 749 quality review must accept the current complete pre/post evidence before job completion.';}
      button.disabled=!enabled;
      button.title=reason;
    });
    renderActionRecovery895();
  }
  function renderSelected(){
    $('jobSummary').innerHTML=selected?`<strong>${esc(selected.customer_name||'Customer')}</strong><br>${esc(selected.service_date||'')} · ${esc(selected.start_slot||'')} · ${esc(selected.package_code||'')}<br>Area: ${esc(selected.service_area_municipality||selected.city||selected.service_area||'Confirm with office')}<br>Stage: ${esc(jobStage(selected))}<br>Progress: ${selected.progress_enabled?'enabled':'not enabled'}<br><strong>Staff instructions:</strong> ${esc(selected.notes||'No additional service notes recorded.')}${continuityVerified()?'':'<div class="notice warn">Read-only last-seen snapshot; current assignment and instructions must be reverified.</div>'}${renderReadinessCard()}`:'Choose an assigned job.';
    updateActionButtons();
    renderShift748();
    renderQuality749();
    renderRuntime();
  }
  function chooseSuggested(){return policy.chooseActive(jobs)||null;}
  async function loadSelectedReadiness(){
    const job=selected;
    const jobId=String(job?.id||'').trim();
    const requestId=++readinessRequest;
    if(!jobId){readiness={jobId:null,state:'idle',intake:null,error:''};renderSelected();return;}
    if(!continuityVerified()){readiness={jobId,state:'error',intake:null,error:'Offline or awaiting manual reconciliation. No intake was queried.'};renderSelected();return;}
    readiness={jobId,state:'loading',intake:null,error:''};
    renderSelected();
    try{
      const out=await api.requestJson('/api/jobsite_intake_get',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({booking_id:jobId})});
      if(requestId!==readinessRequest||String(selected?.id||'')!==jobId)return;
      readiness={jobId,state:'ready',intake:out.intake||null,error:''};
      renderSelected();
    }catch(error){
      if(requestId!==readinessRequest||String(selected?.id||'')!==jobId)return;
      readiness={jobId,state:'error',intake:null,error:error.message||'Job-site intake could not be loaded.'};
      renderSelected();
    }
  }
  function clearInterruption(){
    $('workflowReason').value='';
    $('interruptionKind').value='';
    $('requestReview').checked=false;
  }
  function selectJob(id){
    if(String(selected?.id)!==String(id))clearInterruption();
    selected=jobs.find((job)=>String(job.id)===String(id))||null;
    resetShift748(String(selected?.id||''));
    resetQuality749(String(selected?.id||''));
    fieldGate={jobId:String(selected?.id||''),loaded:false,canStart:false,canComplete:false};
    renderJobs();renderSelected();void loadSelectedReadiness();void loadShift748();void loadQuality749();
  }
  function resolveDeepLink(){
    if(deepLinkHandled||!requestedJobId)return null;
    const match=jobs.find((job)=>String(job.id)===requestedJobId)||null;
    deepLinkHandled=true;
    if(!match){status('The linked job is not in this bounded Detailer workspace. Use Refresh assigned jobs or open it from Operations.','warn');return null;}
    return match;
  }
  async function loadWorkspace({manual=false}={}){
    if(workspaceLoading)return;
    if(navigator.onLine===false){wasDisconnected=true;continuityState(false,'Offline: last-seen assigned jobs remain visible in this tab only. Nothing can be sent or replayed.');status('Offline. Reconnect and tap Refresh assigned jobs; no request was queued.','warn');renderJobs();renderSelected();return;}
    setWorkspaceBusy(true);
    // A manual refresh invalidates any action captured before a slow device operation.
    continuityEpoch++;
    continuityState(false,'Verifying current staff session, assignments and job revisions. Actions are held.');
    const startedEpoch=continuityEpoch;
    if(manual)status('Refreshing assigned jobs…');
    try{
      const oldId=String(selected?.id||'');
      const oldStage=selected?jobStage(selected):null;
      const out=await api.requestJson('/api/detailer/jobs?scope=mobile_v745');
      if(startedEpoch!==continuityEpoch||navigator.onLine===false)throw new Error('Connection changed during refresh. Manually refresh again to reconcile current jobs.');
      if(out.workspace?.session_verified!==true||out.workspace?.canonical_assignment_only!==true)throw new Error('Mobile assignment verification was not confirmed.');
      actor=out.actor||actor;jobs=Array.isArray(out.jobs)?out.jobs:[];
      const keep=oldId;
      const next=resolveDeepLink()||(keep&&jobs.find((job)=>String(job.id)===String(keep)))||chooseSuggested();
      fieldGate={jobId:String(next?.id||''),loaded:false,canStart:false,canComplete:false};
      if(selected?.id!==next?.id)clearInterruption();
      selected=next;
      resetShift748(String(next?.id||''));
      resetQuality749(String(next?.id||''));
      continuityState(true,'Live session and canonical assignments checked. No offline changes were replayed.');
      if(pendingOutcome895){
        const former=pendingOutcome895.snapshot;
        const actual=jobs.find(job=>String(job.id)===former.jobId);
        pendingOutcome895.reconciled=true;
        renderActionRecovery895(mobile895.actionRecoveryMessage895({
          assignmentGone:!actual,
          stageChanged:!!actual&&jobStage(actual)!==former.stage,
          revisionChanged:!!actual&&actual.updated_at!==former.revision
        }));
      }
      renderJobs();renderSelected();void loadSelectedReadiness();void loadShift748();void loadQuality749();
      const message=mobile745?.reconciliationMessage745({wasOffline:wasDisconnected,assignmentGone:!!oldId&&!jobs.some(job=>String(job.id)===oldId),stageChanged:!!oldId&&!!selected&&String(selected.id)===oldId&&jobStage(selected)!==oldStage})||'Current assignment verified.';
      if(manual||wasDisconnected||message.includes('no longer'))status(message,!!oldId&&!jobs.some(job=>String(job.id)===oldId)?'warn':'ok');
      wasDisconnected=false;
    }catch(error){
      continuityState(false,'Could not verify the current assignment. Last-seen data is read-only. Manually retry after reconnecting.');
      status(error.message||'Could not load assigned jobs. No automatic retry was started.','bad');
      if(jobs.length){renderJobs();renderSelected();}
      else $('jobsList').innerHTML='<div class="notice bad">Assigned jobs could not be loaded. No automatic retry was started. Use Refresh assigned jobs to retry manually.</div>';
    }finally{
      setWorkspaceBusy(false);
    }
  }
  async function runAction(action){
    if(!selected)return;
    if(actionBusy895){status('Another action is already being checked or sent. No duplicate request sent.','warn');return;}
    if(pendingOutcome895){status('First reconcile and acknowledge the earlier uncertain action. Nothing was repeated.','warn');return;}
    if(!continuityVerified()){status('No change sent. Reconnect, refresh assigned jobs and review the current job first.','warn');return;}
    if(!selected.updated_at){continuityState(false,'Job revision unavailable. Refresh to reverify before any change.');status('The current job revision is missing; no action was sent.','warn');return;}
    if(!allowedActions().allowed.has(action)){status('Action unavailable at the current job stage. No change sent.','warn');return;}
    const stage=jobStage(selected),gateCurrent=fieldGate.jobId===String(selected.id)&&fieldGate.loaded===true;
    if(action==='start'&&stage==='arrived'&&(!gateCurrent||fieldGate.canStart!==true)){status('Before-service evidence is incomplete. Save the onsite review, customer acknowledgements, staff checklist and an arrival photo.','warn');return;}
    if(action==='complete'&&['detailing','paused'].includes(stage)&&(!gateCurrent||fieldGate.canComplete!==true)){status('Completion is blocked until approved-scope, product-use and completion records plus after photos are saved.','warn');return;}
    if(action==='complete'&&['detailing','paused'].includes(stage)&&(!quality749.loaded||quality749.summary?.approved!==true)){status('Complete QC, resolve exceptions and wait for independent Operations acceptance before completing this job.','warn');return;}
    const reason=$('workflowReason').value.trim();
    const snapshot=mobile895.actionSnapshot895(selected,action,jobStage(selected),continuityEpoch);
    if(!snapshot){status('Job action missing a verified identity or revision. No request sent.','warn');return;}
    const body={booking_id:snapshot.jobId,action,reason,client_v745:true,expected_stage:snapshot.stage,expected_updated_at:snapshot.revision};
    if(action==='pause'||action==='resume'){
      if(action==='pause'&&!$('interruptionKind').value){
        status('Choose a reason for pausing.','bad');$('interruptionKind').focus();return;
      }
      if(!reason){status('Describe the interruption or resolution first.','bad');$('workflowReason').focus();return;}
      if(action==='pause'){
        body.interruption_kind=$('interruptionKind').value;
        body.request_review=$('requestReview').checked;
      }
    }
    if(action==='start')body.expected_intake_updated_at=fieldGate.setupRevision;
    if(action==='complete')body.expected_quality_revision=quality749.summary?.revision||'';
    actionBusy895=true;updateActionButtons();
    try{
      if(action==='arrive'&&navigator.geolocation){
        try{const pos=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:12000,maximumAge:60000}));body.arrived_latitude=pos.coords.latitude;body.arrived_longitude=pos.coords.longitude;}
        catch{status('Device location unavailable. Assignment still requires revalidation.','warn');}
      }
      // Slow geolocation must never permit a stale or different job action.
      const isCurrent=()=>mobile895.actionStillCurrent895(
        snapshot,selected,jobStage(selected),continuityEpoch,{
          verified:continuityVerified(),allowed:allowedActions().allowed.has(action)});
      if(!isCurrent()){
        status('Job, connection or revision changed while preparing the action. Nothing was submitted. Refresh and review.','warn');
        return;
      }
      const out=await api.requestJson('/api/detailer/job_action',{method:'POST',body:JSON.stringify(body)});
      if(!isCurrent()){
        pendingOutcome895={snapshot,reconciled:false};
        continuityState(false,'Response received after a job or connectivity change. Manual source recheck required.');
        renderActionRecovery895();
        status('Server responded after the selected job changed. Do not repeat. Refresh and inspect evidence.','warn');
        return;
      }
      if(out.booking){
        const index=jobs.findIndex((job)=>String(job.id)===String(selected.id));
        const merged={...selected,...out.booking};
        if(index>=0)jobs[index]=merged;selected=merged;
      }
      clearInterruption();
      pendingOutcome895=null;recoveryMessage895='';
      renderActionRecovery895();
      renderJobs();renderSelected();
      liveModule?.setJob?.(selected,currentPolicy);
      if(out.interruption_saved===false)status('Job stage changed but the history entry could not be confirmed. Contact dispatch directly. Do not repeat the action.','bad');
      else if(out.review_requested)status('Paused. Supervisor review flagged in job history. Contact dispatch directly.','ok');
      else status(`Job updated: ${action}. Local state was updated from the authoritative response; no follow-up polling was started.`,'ok');
    }catch(error){
      pendingOutcome895={snapshot,reconciled:false};
      continuityState(false,'Job action outcome needs reconciliation. Refresh assigned jobs before any retry.');
      renderActionRecovery895();
      status(error.ambiguousMutation?`${error.message} Do not repeat the action until you verify the current job state.`:
        `${error.message||'Could not confirm the job action.'} The result may be uncertain; recheck the live source before another action.`,'bad');
    }finally{actionBusy895=false;renderSelected();renderActionRecovery895();}
  }
  async function ensureLiveModule(){
    if(!currentPolicy?.may_load_live_module||!selected)return;
    $('liveJobHost').dataset.loaded='loading';
    try{
      const mod=await loader.load('detailer-live-job','/apps/detailer/live-job-module.js?v=20261108build805&build941=1&v1126=1');
      if(!continuityVerified()||!currentPolicy?.may_load_live_module)return;
      if(!liveModule){
        if(!liveModuleMount805)liveModuleMount805=mod.mount({host:$('liveJobHost'),job:selected,policy:currentPolicy,api,getActor:()=>actor,onJobPatch:(patch)=>{selected={...selected,...patch};const idx=jobs.findIndex((j)=>String(j.id)===String(selected.id));if(idx>=0)jobs[idx]=selected;renderJobs();renderSelected();},onFieldState:(next)=>{fieldGate=next||fieldGate;updateActionButtons();}});
        try{liveModule=await liveModuleMount805;}finally{liveModuleMount805=null;}
        liveModule?.setJob?.(selected,currentPolicy); // Resolve any job/revision switch during the first mount.
      }else liveModule.setJob?.(selected,currentPolicy);
      $('liveJobHost').dataset.loaded='true';
      $('runtimeMessage').innerHTML='<strong>Build 383 field workflow awake.</strong><p class="mini">The module loaded because this job is open. Field evidence, media and messages are user-driven; there is still no recurring network timer.</p>';
      if(requestedMessages&&String(selected.id)===requestedJobId){requestAnimationFrame(()=>$('liveJobHost')?.scrollIntoView({block:'start'}));}
    }catch(error){fieldGate={jobId:String(selected?.id||''),loaded:false,canStart:false,canComplete:false};updateActionButtons();$('liveJobHost').dataset.loaded='false';$('liveJobHost').innerHTML=`<div class="notice bad">Could not load field workflow tools: ${esc(error.message||error)}</div>`;}
  }
  function sleepLiveModule(){
    liveModule?.suspend?.();
    $('liveJobHost').dataset.loaded=liveModule?'suspended':'false';
    if(!liveModule)$('liveJobHost').innerHTML='<div class="notice">Field workflow tools are asleep and their JavaScript has not been requested.</div>';
    $('runtimeMessage').innerHTML=currentPolicy?.mode==='idle'?'<strong>Idle mode.</strong><p class="mini">No live-job monitoring, photo sync, inventory capture, or customer-progress polling is running.</p>':'<strong>Standby mode.</strong><p class="mini">Assigned work can be reviewed and advanced manually. Field media/feed code stays asleep until the job is opened.</p>';
  }
  function bind(){
    $('refreshJobs').addEventListener('click',()=>loadWorkspace({manual:true}));$('mobileRefreshJobs').addEventListener('click',()=>loadWorkspace({manual:true}));
    $('action895Acknowledge')?.addEventListener('click',()=>{
      if(!pendingOutcome895?.reconciled||!continuityVerified())return;
      pendingOutcome895=null;recoveryMessage895='';
      renderActionRecovery895();updateActionButtons();
      status('Manual review acknowledged. The live server remains authoritative; no earlier action was replayed.','ok');
    });
    document.querySelectorAll('[data-build745-filter]').forEach(button=>button.addEventListener('click',()=>{
      boardFilter=button.dataset.build745Filter;
      document.querySelectorAll('[data-build745-filter]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
      renderJobs();
    }));
    globalScope.addEventListener('offline',()=>{continuityEpoch++;wasDisconnected=true;continuityState(false,'Device offline. Last-seen jobs are read-only; no writes, background retry or replay.');renderJobs();renderSelected();status('Offline: reconnect, then manually refresh assigned jobs to verify changes.','warn');});
    globalScope.addEventListener('online',()=>{continuityEpoch++;wasDisconnected=true;continuityState(false,'Connection returned. Press Refresh assigned jobs to recheck assignment and stage; nothing runs automatically.');renderJobs();renderSelected();status('Connection restored. Review and refresh before any action.','warn');});
    document.querySelectorAll('[data-job-action]').forEach((button)=>button.addEventListener('click',()=>runAction(button.dataset.jobAction)));
    document.querySelectorAll('[data-shift-punch]').forEach(button=>button.addEventListener('click',()=>punchShift748(button.dataset.shiftPunch)));
    $('shift748Reload').addEventListener('click',()=>loadShift748());
    $('shift748Retry').addEventListener('click',()=>shift748.pending&&punchShift748(shift748.pending.punch,{retry:true}));
    $('shift748Submit').addEventListener('click',submitShift748);
    $('quality749Phase').addEventListener('change',quality749PhaseOptions);
    $('quality749Reload').addEventListener('click',loadQuality749);
    $('quality749Save').addEventListener('click',()=>sendQuality749('check',{phase:$('quality749Phase').value,item:$('quality749Item').value,result:$('quality749Result').value,note:$('quality749Note').value.trim()}));
    $('quality749Raise').addEventListener('click',()=>sendQuality749('issue',{kind:$('quality749IssueType').value,note:$('quality749IssueNote').value.trim(),evidence_id:$('quality749Evidence').value.trim()}));
    $('quality749Retry').addEventListener('click',()=>quality749.pending&&sendQuality749(quality749.pending.action,quality749.pending.payload,{retry:true}));
    $('quality749Submit').addEventListener('click',submitQuality749);
    document.addEventListener('visibilitychange',()=>{renderRuntime();liveModule?.setVisibility?.(!document.hidden&&continuityVerified());});
  }
  async function boot(){
    if(!api||!policy||!loader||!resolver)throw new Error('Build 271 app-core did not load.');
    mobile745=await import('/assets/detailer-mobile-dayboard-v745.mjs?v=20261212v1122');
    mobile895=await import('/assets/detailer-action-guard-v895.mjs?v=20261115build895');
    continuityState(false,'Waiting for staff session and assignment verification.');
    bind();
    await globalScope.AdminShell.boot({pageKey:'app-detailer',onReady:async({actor:currentActor})=>{
      actor=currentActor||null;
      await resolver.loadRuntimeFlags();
      if(!resolver.canAccess('detailer',actor)){location.replace('/app/');return;}
      resolver.remember('detailer');
      globalScope.RosieAppCore.ModuleNavigation?.renderHome?.('detailer');
      await loadWorkspace();
    }});
  }
  boot().catch((error)=>status(error.message||'Could not start Detailer App.','bad'));
})(window);
