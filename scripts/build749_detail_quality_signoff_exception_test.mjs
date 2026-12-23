import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {QC_EVENT749,QC_ITEMS749,reconcileQuality749,qcReceiptId749} from '../functions/api/_lib/quality-v749.js';
import {onRequestPost as staffPost} from '../functions/api/detailer/quality_v749.js';

const booking='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const staff='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
let serial=1;
const add=(type,payload={})=>({id:`00000000-0000-4000-8000-${String(serial++).padStart(12,'0')}`,booking_id:booking,created_at:new Date(Date.UTC(2026,10,2,12,serial)).toISOString(),event_type:type,payload});
const media=[{id:booking,stage:'arrival',visibility:'internal',review_status:'approved',media_url:'private/original.jpg'},
 {id:staff,stage:'final',visibility:'internal',review_status:'approved',media_url:'private/original-after.jpg'}];
let events=[];
let s=reconcileQuality749(events,[]);
assert.equal(s.source_ready,false);assert.equal(s.approved,false);assert.equal(s.photos.after,false);
for(const [phase,items] of Object.entries(QC_ITEMS749))for(const item of items)events.push(add(QC_EVENT749.check,{phase,item,result:'pass',note:'Observed directly'}));
s=reconcileQuality749(events,media);assert.equal(s.source_ready,true);assert.equal(s.approved,false);assert.equal(s.status,'ready_for_review');
const nA=events.slice();nA.push(add(QC_EVENT749.check,{phase:'before',item:'worksite_safety',result:'not_applicable',note:'Denied even with an explanatory note'}));
assert.equal(reconcileQuality749(nA,media).source_ready,false,'Safety cannot be bypassed with not applicable');
const submitted=add(QC_EVENT749.submit,{staff_user_id:staff,revision:s.revision});events.push(submitted);
s=reconcileQuality749(events,media);assert.equal(s.status,'review_pending');
events.push(add(QC_EVENT749.review,{submission_id:submitted.id,decision:'accepted',note:'Independent verified checklist'}));
s=reconcileQuality749(events,media);assert.equal(s.approved,true);
const issue=add(QC_EVENT749.issue,{kind:'damage_concern',note:'Damage must be inspected by owner',actor_id:staff});events.push(issue);
s=reconcileQuality749(events,media);assert.equal(s.approved,false);assert.equal(s.open_issue_count,1);assert.equal(s.status,'exception_hold');
events.push(add(QC_EVENT749.resolve,{issue_id:issue.id,evidence_id:staff,note:'Not permitted to close claim as rework'}));
s=reconcileQuality749(events,media);assert.equal(s.open_issue_count,1,'Claims/disputes cannot close as routine rework');
const before=events.slice(0,8),rework=add(QC_EVENT749.issue,{kind:'rework',note:'Door jamb still dusty',actor_id:staff});before.push(rework);
let r=reconcileQuality749(before,media);assert.equal(r.open_issue_count,1);
before.push(add(QC_EVENT749.resolve,{issue_id:rework.id,evidence_id:staff,actor_id:'manager',note:'Inspected follow-up photo'}));
r=reconcileQuality749(before,media);assert.equal(r.open_issue_count,0);assert.equal(r.approved,false,'New source revision needs fresh submission and review');
assert.equal(reconcileQuality749(before,[{...media[0],visibility:'customer'},media[1]]).source_ready,false,'Public or unreviewed photo does not stand in for private original evidence');
assert.equal(await qcReceiptId749(['submit',booking,staff,r.revision]),await qcReceiptId749(['submit',booking,staff,r.revision]));
assert.notEqual(await qcReceiptId749(['submit',booking,staff,r.revision]),await qcReceiptId749(['review',booking,r.revision]));

// Without a current signed-in staff session, no QC write is even attempted.
let calls=0;const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{calls++;throw Error('No network needed for unauthenticated rejection');};
try{
  const response=await staffPost({request:new Request('https://rosiedazzlers.ca/api/detailer/quality_v749',{method:'POST',headers:{origin:'https://other.invalid','content-type':'application/json'},body:JSON.stringify({action:'check',booking_id:booking,expected_revision:'',phase:'before',item:'existing_condition',result:'pass'})}),env:{SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'invalid-test-only'}});
  assert.ok(response.status>=400);assert.equal(calls,0);
}finally{globalThis.fetch=originalFetch;}
const source=(p)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const detailer=source('apps/detailer/detailer-app.js'),jobAction=source('functions/api/detailer/job_action.js'),signoff=source('functions/api/progress/signoff.js'),customer=source('progress.html');
assert.match(detailer,/quality749\.summary\?\.approved!==true/);assert.match(jobAction,/quality\.approved/);
assert.match(signoff,/qualitySnapshot749/);assert.match(customer,/quality749CustomerAck/);assert.match(customer,/signature_data_url:signCanvas\.toDataURL/);
assert.match(signoff,/acknowledgement_749/);assert.match(signoff,/signer_type=eq\.customer/);
assert.match(source('complete.html'),/acknowledgement_749: true/);
assert.equal(source('complete.html'),source('complete/index.html'));
assert.match(source('functions/api/detailer/quality_v749.js'),/submission\.staff_user_id===actor\.id/);
assert.match(source('functions/api/detailer/quality_v749.js'),/damage and customer claims require their separate authorized process/);
assert.match(source('functions/api/progress/view.js'),/quality_handoff_v749:qualityCustomer/);
assert.equal(source('progress.html'),source('progress/index.html'));
assert.equal(source('admin-progress.html'),source('admin-progress/index.html'));
assert.equal(source('admin-quality.html'),source('admin-quality/index.html'));
assert.match(source('admin-progress.html'),/admin-quality\.html/);
console.log('Build 749 PASS: pre/post checklist, evidence, independent review, claim hold, source-drift invalidation, genuine customer signoff and route parity.');

// V11.26 exact task plan and independent booked-scope acceptance.
const {buildTasks1126,taskRevision1126,selectionRevision1126,encodeTaskReceipt1126,taskQualityEvidence1126,parseTaskRecord1126}=await import('../assets/detailer-service-tasks-v1126.mjs');
const booked1126={id:booking,updated_at:'2026-12-16T14:00:00Z',package_code:'wash',addons:[],assigned_staff_user_id:staff,assigned_staff_email:'worker@fixture.invalid',status:'confirmed',job_status:'in_progress',current_workflow_stage:'detailing'};
const plan1126=buildTasks1126(booked1126,{package_map:{wash:{included_services:[{name:'Wash'},{name:'Leather',optional_condition_note:'If equipped'}]}}});
const scope1126={plan:plan1126,revision:await taskRevision1126(plan1126),selection_revision:await selectionRevision1126(booked1126)};
const items1126=[{id:'package:0',state:'done',reason:''},{id:'package:1',state:'not_applicable',reason:'No leather fitted'}];
const note1126=encodeTaskReceipt1126(scope1126,{revision:scope1126.revision,items:items1126,plan:{invented:true}});
assert.deepEqual(parseTaskRecord1126(note1126).plan,plan1126,'Client plan ignored');
const record1126={id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',staff_user_id:staff,note:note1126,visibility:'internal',source_channel:'detailer',review_status:'not_required',thread_status:'internal_only'};
let evidence1126=await taskQualityEvidence1126(record1126,booked1126);
assert.equal(evidence1126.ready,true);
assert.equal((await taskQualityEvidence1126(record1126,{...booked1126,package_code:'other'})).ready,false,'Changed booked selection cannot reuse old checklist');
assert.equal((await taskQualityEvidence1126({...record1126,visibility:'customer'},booked1126)).ready,false);
const blocked1126=encodeTaskReceipt1126(scope1126,{revision:scope1126.revision,items:[{...items1126[0],state:'blocked',reason:'Water unavailable'},items1126[1]]});
assert.equal((await taskQualityEvidence1126({...record1126,note:blocked1126},booked1126)).ready,false);
const taskEvents1126=[];
for(const [phase,items] of Object.entries(QC_ITEMS749))for(const item of items)taskEvents1126.push(add(QC_EVENT749.check,{phase,item,result:'pass',note:'Observed directly'}));
let qc1126=reconcileQuality749(taskEvents1126,media,evidence1126);
assert.equal(qc1126.source_ready,true);
const submission1126=add(QC_EVENT749.submit,{staff_user_id:staff,revision:qc1126.revision});
taskEvents1126.push(submission1126);
const manager1126={id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',role_code:'admin',full_name:'Fixture Supervisor',email:'supervisor@fixture.invalid',is_active:true,can_manage_bookings:true};
let activeReviewer1126=manager1126,writes1126=0,taskRow1126=record1126,bookingRow1126=booked1126;
globalThis.fetch=async(input,options={})=>{
  const u=new URL(input),method=options.method||'GET',table=u.pathname.split('/').pop();
  assert.equal(u.origin,'https://fixture.invalid');
  if(method==='GET'){
    if(table==='staff_auth_sessions')return Response.json([{id:'fixture',expires_at:'2030-01-01T00:00:00Z',revoked_at:null,staff_user:activeReviewer1126}]);
    if(table==='staff_users')return Response.json([activeReviewer1126]);
    if(table==='bookings')return Response.json([bookingRow1126]);
    if(table==='booking_events')return Response.json(u.searchParams.get('event_type')==='eq.detail_service_scope_recovered_v1126'?taskEvents1126.filter(x=>x.event_type==='detail_service_scope_recovered_v1126').slice(-1):taskEvents1126.filter(x=>x.event_type!=='detail_service_scope_recovered_v1126'));
    if(table==='job_media')return Response.json(media);
    if(table==='job_updates')return Response.json(taskRow1126?[taskRow1126]:[]);
  }
  if(method==='POST'&&table==='booking_events'){writes1126++;const row=JSON.parse(options.body)[0];taskEvents1126.push({...row,created_at:new Date(Date.UTC(2026,10,2,16)).toISOString()});return Response.json([row]);}
  throw Error('Unexpected operation '+method+' '+table);
};
const reviewerRequest1126=(payload)=>({reviewer749:true,env:{SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only'},request:new Request('https://rosiedazzlers.ca/api/admin/quality_review_v749',{method:'POST',headers:{origin:'https://rosiedazzlers.ca','content-type':'application/json',Cookie:'rd_staff_session=test'},body:JSON.stringify({booking_id:booking,action:'review',expected_revision:qc1126.revision,submission_id:submission1126.id,decision:'accepted',note:'Checked the actual source',...payload})})});
try{
  let response=await staffPost(reviewerRequest1126({}));assert.equal(response.status,403,await response.clone().text());assert.equal(writes1126,0);
  activeReviewer1126={...manager1126,id:staff};
  response=await staffPost(reviewerRequest1126({confirm_booked_scope:true,scope_reference:'Original work order fixture'}));assert.equal(response.status,403,await response.clone().text());assert.equal(writes1126,0);
  activeReviewer1126=manager1126;
  const priorId=media[1].id;
  media[1].id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const stalePhoto=await staffPost(reviewerRequest1126({confirm_booked_scope:true,scope_reference:'Original work order fixture'}));
  assert.equal(stalePhoto.status,409);
  assert.equal((await stalePhoto.json()).code,'stale_revision');
  assert.equal(writes1126,0);
  media[1].id=priorId;
  response=await staffPost(reviewerRequest1126({confirm_booked_scope:true,scope_reference:'Original work order fixture'}));assert.equal(response.status,200,await response.clone().text());
  assert.equal(writes1126,1);assert.equal((await response.json()).summary.approved,true);
  assert.equal(taskEvents1126.at(-1).payload.task_record_id,record1126.id);
  taskRow1126={...record1126,id:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'};
  const {qualitySnapshot749,requireTaskCompletion1126}=await import('../functions/api/_lib/quality-store-v749.js');
  const stale=await qualitySnapshot749({SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only'},booking);
  assert.equal(stale.summary.approved,false,'New task record requires fresh independent decision');
  assert.equal((await requireTaskCompletion1126({SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only'},booking)).allowed,false);
  const env1126={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only'};
  taskRow1126=null;
  const missing=await qualitySnapshot749(env1126,booking);
  assert.equal(missing.summary.service_tasks.required,true);
  assert.equal(missing.summary.approved,false);
  assert.equal((await requireTaskCompletion1126(env1126,booking)).allowed,false,'Active job cannot bypass missing task checklist');
  bookingRow1126={...booked1126,status:'completed',job_status:'completed',current_workflow_stage:'completed'};
  assert.equal((await requireTaskCompletion1126(env1126,booking)).allowed,true,'Already completed historical booking is not retroactively enrolled');
  bookingRow1126=booked1126;
  const recoveryRequest={action:'recover_scope',expected_revision:missing.summary.revision,expected_booking_revision:booked1126.updated_at,expected_selection_revision:await selectionRevision1126(booked1126),reference:'Actual original work order fixture',tasks:[{label:'Original exterior wash',condition:''}],confirmed_original_scope:true,operation_id:'ffffffff-ffff-4fff-8fff-ffffffffffff'};
  let deniedRecovery=await staffPost(reviewerRequest1126({...recoveryRequest,confirmed_original_scope:false}));
  assert.equal(deniedRecovery.status,400,await deniedRecovery.clone().text());assert.equal(writes1126,1);
  activeReviewer1126={...manager1126,id:staff};
  deniedRecovery=await staffPost(reviewerRequest1126(recoveryRequest));assert.equal(deniedRecovery.status,403,await deniedRecovery.clone().text());assert.equal(writes1126,1);
  activeReviewer1126=manager1126;
  deniedRecovery=await staffPost(reviewerRequest1126({...recoveryRequest,expected_selection_revision:'wrong'}));assert.equal(deniedRecovery.status,409,await deniedRecovery.clone().text());assert.equal(writes1126,1);
  const recovered=await staffPost(reviewerRequest1126(recoveryRequest));assert.equal(recovered.status,200,await recovered.clone().text());assert.equal(writes1126,2);
  const {latestRecoveredScope1126}=await import('../functions/api/_lib/task-scope-recovery-v1126.js');
  const recovery=await latestRecoveredScope1126(env1126,booked1126);assert.equal(recovery.plan.tasks[0].label,'Original exterior wash');
  assert.equal(await latestRecoveredScope1126(env1126,{...booked1126,package_code:'changed'}),null,'Changed booking selections invalidate historical attestation');
  taskRow1126=record1126;
  assert.equal((await qualitySnapshot749(env1126,booking)).summary.service_tasks.ready,false,'New original-scope receipt invalidates older task progress');
  const recoveredScope={plan:recovery.plan,revision:await taskRevision1126(recovery.plan),selection_revision:await selectionRevision1126(booked1126)};
  const recoveredNote=encodeTaskReceipt1126(recoveredScope,{revision:recoveredScope.revision,items:[{id:'recovered:0',state:'done',reason:''}]});
  taskRow1126={...record1126,note:recoveredNote};
  assert.equal((await qualitySnapshot749(env1126,booking)).summary.service_tasks.ready,true);
  assert.equal((await requireTaskCompletion1126(env1126,booking)).allowed,false,'Recovered plan alone cannot replace independent quality acceptance');
}finally{globalThis.fetch=originalFetch;}
console.log('V11.26 exact task receipt, scope drift, blocked-task hold, independent scope decision and stale approval invalidation passed.');

const {reworkPhotos1129}=await import('../functions/api/_lib/quality-v749.js');
const correction={...media[1],created_at:'2026-12-01T16:00:00Z'};
const issue1129={opened_at:'2026-12-01T15:00:00Z'};
assert.deepEqual(reworkPhotos1129([correction,...[
  {created_at:issue1129.opened_at},{created_at:'invalid'},{thread_status:'hidden'},
  {thread_status:'removed'},{review_status:'rejected'},{visibility:'customer'},{media_url:null}
].map(change=>({...correction,...change}))],issue1129),
  [{id:staff,stage:'final',created_at:correction.created_at}]);
const packet=events.slice(0,events.indexOf(submitted)+2);
assert.equal(reconcileQuality749(packet,[...media].reverse()).approved,true);
assert.equal(reconcileQuality749(packet,[media[0],{...correction,id:'replacement'}]).approved,false);
assert.equal(reconcileQuality749(packet,[media[0],{...correction,thread_status:'hidden'}]).approved,false);
console.log('V11.29 private evidence filtering, projection and photo revision tests passed.');
