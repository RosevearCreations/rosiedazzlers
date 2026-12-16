import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FIELD_STEPS805,fieldGuide805,proofCounts805} from '../assets/detailer-job-guide-v805.mjs';
import {onRequestPost as onsitePost} from '../functions/api/detailer/onsite_setup_v746.js';

const path=url=>readFileSync(new URL(url,import.meta.url),'utf8');
const good={jobId:'job',loaded:true,onsiteReady:true,beforePhoto:true,checklist:true,
  addons:false,products:false,completion:false,afterPhoto:false,canStart:true,canComplete:false};
const options={fieldState:good,stage:'detailing',assignmentVerified:true,feedVerified:true,online:true,pendingUpload:false};
const verified=fieldGuide805(options);
assert.equal(FIELD_STEPS805.length,7);
assert.equal(verified.current,true);
assert.equal(verified.complete,3);
assert.equal(verified.next.key,'addons');
assert.equal(verified.steps.find(item=>item.key==='beforePhoto').status,'done');
assert.equal(fieldGuide805({...options,stage:'arrived',fieldState:{...good,onsiteReady:false}}).next.key,'onsiteReady');
assert.equal(fieldGuide805({...options,stage:'detailing',fieldState:{...good,onsiteReady:false}}).steps[0].status,'review');
assert.equal(fieldGuide805({...options,feedVerified:false}).steps.every(item=>item.status==='recheck'),true);
assert.equal(fieldGuide805({...options,assignmentVerified:false}).next,null);
assert.equal(fieldGuide805({...options,online:false}).current,false);
assert.equal(fieldGuide805({...options,pendingUpload:true}).next,null,'Uncertain original upload blocks guided next action');
assert.equal(fieldGuide805({...options,fieldState:{...good,loaded:false}}).current,false,'Failed evidence read cannot claim ready');
assert.equal(fieldGuide805({...options,fieldState:{...good,addons:true,products:true,completion:true,afterPhoto:true,canComplete:true}}).message.includes('Independent quality'),true);
assert.deepEqual(proofCounts805({stage_counts:{arrival:2,final:1}}),{before:2,after:1});
assert.deepEqual(proofCounts805({stage_counts:{arrival:-1,final:'not-a-number'}}),{before:0,after:0});
assert.deepEqual(proofCounts805(null),{before:0,after:0});

// Verify the scoped onsite read remains available after Start, without extending edit authority.
const origin='https://rosiedazzlers.ca',db='https://mock-db.invalid';
const bookingId='dab89e67-cc92-4b6a-832f-64b8d5f22842';
const staffId='ac697b64-72f5-4ed5-bbaa-c761bdf8c82d';
const actor={id:staffId,role_code:'detailer',is_active:true,full_name:'Test Detailer',email:'test@staff.invalid'};
let stage='detailing',writeCount=0;
const revision='2026-11-02T15:00:00Z';
const intake={id:'intake-test',booking_id:bookingId,updated_at:revision};
const event={id:'7d86ec6e-233e-42af-8a89-135e4223c3d9',event_type:'detailer_onsite_setup_v746',created_at:revision,
  payload:{intake_revision:revision,photo_consent:'internal_job_evidence'}};
const originalFetch=globalThis.fetch;
globalThis.fetch=async(input,options={})=>{
  const url=new URL(input);assert.equal(url.origin,db,'No real database accessed');
  const table=url.pathname.split('/').pop();
  if((options.method||'GET')!=='GET'){writeCount++;throw new Error('Read-only test unexpectedly attempted a write');}
  if(table==='staff_auth_sessions')return Response.json([{id:'test',expires_at:'2030-01-01T00:00:00Z',revoked_at:null,staff_user:actor}]);
  if(table==='staff_users')return Response.json([actor]);
  if(table==='booking_staff_assignments')return Response.json([]);
  if(table==='bookings')return Response.json([{id:bookingId,updated_at:revision,status:'confirmed',job_status:'in_progress',current_workflow_stage:stage,assigned_staff_user_id:staffId,assigned_staff_email:actor.email}]);
  if(table==='jobsite_intake')return Response.json([intake]);
  if(table==='booking_events')return Response.json([event]);
  throw new Error(`Unexpected table: ${table}`);
};
const request=(action,{cookie=true,requestOrigin=origin}={})=>({env:{SUPABASE_URL:db,SUPABASE_SERVICE_ROLE_KEY:'test-only'},
  request:new Request(`${origin}/api/detailer/onsite_setup_v746`,{method:'POST',headers:{Origin:requestOrigin,
    'Content-Type':'application/json',...(cookie?{Cookie:'rd_staff_session=test'}:{})},body:JSON.stringify({booking_id:bookingId,action})})});
try{
  for(const active of ['detailing','paused']){
    stage=active;
    const result=await onsitePost(request('load'));assert.equal(result.status,200,await result.clone().text());
    const body=await result.json();
    assert.equal(body.receipt.photo_consent,'internal_job_evidence');
    assert.equal(body.receipt.id,event.id);
    assert.equal(body.receipt.intake_revision,revision);
    assert.equal(body.booking_revision,revision);
    assert.equal((await onsitePost(request('save'))).status,409,'No post-start editing');
  }
  assert.equal((await onsitePost(request('load',{cookie:false}))).status,401);
  assert.equal((await onsitePost(request('load',{requestOrigin:'https://outsider.invalid'}))).status,403);
  stage='scheduled';assert.equal((await onsitePost(request('load'))).status,409);
  stage='detailing';
  event.payload.intake_revision='2026-11-01T15:00:00Z';
  const stale=await onsitePost(request('load'));
  assert.equal(stale.status,200);
  assert.equal((await stale.json()).receipt,null,'Stale persisted consent cannot authorize recovery');
  event.payload.intake_revision=revision;
  assert.equal(writeCount,0,'Test-only proof read made no mutations');
}finally{globalThis.fetch=originalFetch;}

const app=path('../app/detailer/index.html'),live=path('../apps/detailer/live-job-module.js');
const client=path('../apps/detailer/detailer-app.js');
for(const marker of ['fieldGuide805Steps','fieldGuide805Photos','fieldGuide805Recheck','fieldGuide805Inspect',
  'data-guide805-target','feedVerified805=false','feedSequence805','original_sha256','onsite746.receipt?.photo_consent','canRecoverPending805',
  'document.body.dataset.build745Sync','No automatic retry'])assert.ok(live.includes(marker),`Missing mobile recovery control: ${marker}`);
assert.ok(app.includes('data-build805="mobile-job-guide-and-proof-recovery"'));
assert.ok(app.includes('field-guide805-grid'));
assert.ok(client.includes('live-job-module.js?v=20261108build805'));
assert.ok(client.includes('liveModuleMount805=mod.mount('),'Rapid job refreshes share one lazy field-module mount');
assert.ok(client.includes('liveModule?.setJob?.(selected,currentPolicy)'),'Selection is reconciled after lazy mount');
assert.doesNotMatch(live,/setInterval\s*\(|localStorage|indexedDB|SyncManager/,'No automatic polling or private offline snapshot');
console.log('Build 805 PASS: evidence-derived mobile guide, before/after proof, read-only consent after Start, stale feed refusal, manual upload recovery and no new authority.');

import {photoGuide1124,duplicatePhoto1124} from '../assets/detailer-job-guide-v805.mjs';
import {captureDetails940} from '../functions/api/_lib/media-capture-v747.js';
const hash1124='a'.repeat(64),photo1124={id:'private-photo',kind:'photo',visibility:'internal',stage:'arrival'};
const feed1124={media:[photo1124],workflow_events:[{event_type:'detailer_original_photo_v747',payload:{job_media_id:photo1124.id,original_sha256:hash1124,authentic_stage:'arrival',capture_details:{viewpoint:'front'}}}]};
assert.deepEqual(photoGuide1124(feed1124,'final',{verified:true}).outstanding,['front']);
assert.deepEqual(photoGuide1124(feed1124,'final',{verified:false}).outstanding,[]);
assert.equal(duplicatePhoto1124(feed1124,hash1124,{verified:true}),true);
assert.equal(duplicatePhoto1124(feed1124,hash1124,{verified:false}),false);
assert.equal(captureDetails940({viewpoint:'driver_side'}).viewpoint,'driver_side');
assert.equal(captureDetails940({viewpoint:'invented'}),null);
for(const token of ['photo1124Camera','photo1124File','photo1124Angles','duplicatePhoto1124'])assert.ok(live.includes(token));

import {draftStatus1125} from '../assets/offline-original-v941.mjs';
const now1125=Date.parse('2026-12-12T12:00:00Z'),ttl1125=86400000;
assert.deepEqual(draftStatus1125({created_at:now1125,expires_at:now1125+ttl1125},now1125),{available:true,expires_at:now1125+ttl1125});
assert.equal(draftStatus1125({created_at:now1125,expires_at:now1125+ttl1125},now1125+ttl1125).available,false);
assert.equal(draftStatus1125({created_at:now1125,expires_at:now1125+ttl1125*2},now1125).available,false);
assert.equal(draftStatus1125(null,now1125).available,false);
assert.ok(live.includes('inspect1125Draft'));assert.ok(live.includes('pendingCapture747!==pending'));

// V11.26 service task mapping and explicit exceptions; no database writes.
const {buildTasks1126,taskRevision1126,validateTasks1126}=await import('../assets/detailer-service-tasks-v1126.mjs');
const taskPlan1126=buildTasks1126({package_code:'wash',addons:[]},{package_map:{wash:{included_services:[{name:'Wash'},{name:'Leather',optional_condition_note:'Where equipped'}]}}});
const taskRev1126=await taskRevision1126(taskPlan1126);
const taskItems1126=[{id:'package:0',state:'done',reason:''},{id:'package:1',state:'not_applicable',reason:'No leather seats'}];
assert.ok(validateTasks1126(taskPlan1126,taskRev1126,{revision:taskRev1126,items:taskItems1126}));
assert.equal(validateTasks1126(taskPlan1126,taskRev1126,{revision:taskRev1126,items:[{...taskItems1126[0],state:'not_applicable',reason:'Not wanted'},taskItems1126[1]]}),null);

// V11.26 regression: checklist progress must bypass both customer and staff delivery queues.
const noteHandler1126=path('../functions/api/detailer/job_note_post.js');
const notificationBranch1126=noteHandler1126.slice(noteHandler1126.indexOf('let notification = null;'));
assert.match(notificationBranch1126,/if \(taskRecord1126\)\s*\{\s*(?:\/\/[^\n]*\n\s*)?notification = \{ ok:false, skipped:true, reason:'private_service_task_progress' \};\s*\} else if \(audience === 'customer'\)/);
assert.ok(notificationBranch1126.indexOf('private_service_task_progress')<notificationBranch1126.indexOf('queueCustomerLiveAlert('));
assert.ok(notificationBranch1126.indexOf('private_service_task_progress')<notificationBranch1126.indexOf('queueStaffLiveAlert('));

// V11.26 behavioral route regression: only mock database calls, including denied requests.
// Cloudflare Pages bundles bare JSON imports; Node 22 requires an explicit JSON
// import attribute. Limit the Node-only loader adapter to the exact canonical
// catalogue URL, preserving the real JSON content and production loader unchanged.
const {register: registerNodeLoader1126}=await import('node:module');
const catalogUrl1126=new URL('../functions/api/data/rosie_services_pricing_and_packages.json',import.meta.url).href;
registerNodeLoader1126('data:text/javascript,'+encodeURIComponent(
  `export async function load(url, context, nextLoad) {
    if (url === ${JSON.stringify(catalogUrl1126)}) {
      return nextLoad(url, {...context, importAttributes: {...context.importAttributes, type:'json'}});
    }
    return nextLoad(url, context);
  }`
),import.meta.url);
const {onRequestPost:postTaskNote1126}=await import('../functions/api/detailer/job_note_post.js');
const {onRequestPost:readTaskScope1126}=await import('../functions/api/detailer/service_tasks_v1126.js');
const booked1126={id:bookingId,updated_at:revision,package_code:'ala_carte',
  addons:[{code:'test_wash',label:'Fixture wash',quote_required:false,cents:1200}],
  assigned_staff_user_id:staffId,assigned_staff_email:actor.email,
  status:'confirmed',job_status:'in_progress',current_workflow_stage:'detailing'};
const plan1126=buildTasks1126(booked1126,{});
const rev1126=await taskRevision1126(plan1126);
const note1126='[SERVICE TASKS V11.26] '+JSON.stringify({revision:rev1126,items:[{id:'addon:test_wash',state:'done',reason:''}]});
let calls1126=[],assigned1126=true;
globalThis.fetch=async(input,options={})=>{
  const url=new URL(input),method=options.method||'GET',table=url.pathname.split('/').pop();
  calls1126.push({origin:url.origin,method,table,body:options.body?JSON.parse(options.body):null});
  assert.equal(url.origin,db,'No live endpoint may be accessed');
  if(method==='GET'){
    if(table==='staff_auth_sessions')return Response.json([{id:'test',expires_at:'2030-01-01T00:00:00Z',revoked_at:null,staff_user:actor}]);
    if(table==='staff_users')return Response.json([actor]);
    if(table==='booking_staff_assignments'||table==='app_management_settings'||table==='booking_events')return Response.json([]);
    if(table==='bookings')return Response.json([assigned1126?booked1126:{...booked1126,assigned_staff_user_id:null,assigned_staff_email:'other@staff.invalid'}]);
  }
  if(table==='job_updates'&&method==='POST')return Response.json([{id:'test-private-update',...JSON.parse(options.body)[0]}]);
  if(table==='booking_events'&&method==='POST')return Response.json([]);
  if(table==='bookings'&&method==='PATCH')return Response.json([]);
  throw Error('Unexpected mock operation: '+method+' '+table);
};
const taskRequest1126=(route,patch={},requestOrigin=origin,cookie=true)=>({
  env:{SUPABASE_URL:db,SUPABASE_SERVICE_ROLE_KEY:'test-only',ADMIN_NOTIFICATION_EMAIL:'admin@staff.invalid'},
  request:new Request(origin+'/api/detailer/'+route,{method:'POST',
    headers:{Origin:requestOrigin,'Content-Type':'application/json',...(cookie?{Cookie:'rd_staff_session=test'}:{})},
    body:JSON.stringify({booking_id:bookingId,note:note1126,audience:'internal',stage:'during',expected_updated_at:revision,...patch})})
});
try{
  const scope=await readTaskScope1126(taskRequest1126('service_tasks_v1126'));
  assert.equal(scope.status,200,await scope.clone().text());
  assert.equal((await scope.json()).revision,rev1126);
  for(const [patch,requestOrigin,cookie,status] of [
    [{audience:'customer'},origin,true,403],
    [{audience:'review'},origin,true,403],
    [{customer_action_required:true},origin,true,403],
    [{expected_updated_at:'stale'},origin,true,409],
    [{},'https://outsider.invalid',true,403],
    [{},origin,false,401]
  ]){
    calls1126=[];
    const denied=await postTaskNote1126(taskRequest1126('job_note_post',patch,requestOrigin,cookie));
    assert.equal(denied.status,status,await denied.clone().text());
    assert.equal(calls1126.filter(c=>c.method!=='GET').length,0,'Denied request attempted mutation');
  }
  assigned1126=false;calls1126=[];
  const denied=await postTaskNote1126(taskRequest1126('job_note_post'));
  assert.equal(denied.status,403,await denied.clone().text());
  assert.equal(calls1126.filter(c=>c.method!=='GET').length,0);
  assigned1126=true;calls1126=[];
  const saved=await postTaskNote1126(taskRequest1126('job_note_post'));
  assert.equal(saved.status,200,await saved.clone().text());
  const result=await saved.json();
  assert.equal(result.update.visibility,'internal');
  assert.equal(result.update.customer_visible_at,null);
  assert.equal(result.notification.reason,'private_service_task_progress');
  assert.deepEqual(calls1126.filter(c=>c.method!=='GET').map(c=>[c.method,c.table]),
    [['POST','job_updates'],['POST','booking_events'],['PATCH','bookings']]);
  assert.ok(calls1126.every(c=>['staff_auth_sessions','staff_users','booking_staff_assignments','app_management_settings','bookings','job_updates','booking_events'].includes(c.table)),'No notification or other provider calls');
}finally{globalThis.fetch=originalFetch;}
console.log('V11.26 mock route: private progress, negative authorization, stale revision and zero notification calls.');

// V11.26: reserved private task history must not be forged, published, hidden or deleted
// by the legacy/general progress APIs. A normal update remains moderatable.
const {onRequestPost:adminModerate1126}=await import('../functions/api/admin/progress_moderate.js');
const {onRequestPost:legacyModerate1126}=await import('../functions/api/progress_moderate.js');
const {onRequestPost:adminDelete1126}=await import('../functions/api/admin/progress_delete.js');
const {onRequestPost:legacyDelete1126}=await import('../functions/api/progress_delete.js');
const {onRequestPost:adminPost1126}=await import('../functions/api/admin/progress_post.js');
const {onRequestPost:legacyPost1126}=await import('../functions/api/progress_post.js');
const {customerRows:customerRows1126}=await import('../functions/api/progress/view.js');
const manager1126={...actor,role_code:'admin',can_manage_bookings:true,can_manage_progress:true};
const updateId1126='078ac7fe-7560-4d70-a2bc-b81fc9578c02';
let private1126=true,requestMethods1126=[];
globalThis.fetch=async(input,options={})=>{
  const url=new URL(input),method=options.method||'GET',table=url.pathname.split('/').pop();
  assert.equal(url.origin,db,'No live endpoint may be accessed');
  requestMethods1126.push(method);
  if(method==='GET'){
    if(table==='staff_auth_sessions')return Response.json([{id:'test',expires_at:'2030-01-01T00:00:00Z',revoked_at:null,staff_user:manager1126}]);
    if(table==='staff_users')return Response.json([manager1126]);
    if(table==='job_updates')return Response.json([{id:updateId1126,booking_id:bookingId,note:private1126?note1126:'Ordinary progress',created_by:manager1126.full_name,visibility:'internal'}]);
    if(table==='bookings')return Response.json([booked1126]);
    if(table==='booking_staff_assignments')return Response.json([]);
  }
  if(method==='PATCH'&&table==='job_updates'&&!private1126)return Response.json([{id:updateId1126,visibility:'customer'}]);
  throw Error('Unexpected mock operation: '+method+' '+table);
};
const genericRequest1126=(route,body)=>({env:{SUPABASE_URL:db,SUPABASE_SERVICE_ROLE_KEY:'test-only'},request:new Request(origin+'/api/'+route,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:'rd_staff_session=test'},body:JSON.stringify(body)})});
try{
  for(const [handler,route,body] of [
    [adminModerate1126,'admin/progress_moderate',{entity:'update',id:updateId1126,action:'approve_customer'}],
    [legacyModerate1126,'progress_moderate',{entity:'update',id:updateId1126,action:'hidden'}],
    [adminDelete1126,'admin/progress_delete',{update_id:updateId1126}],
    [legacyDelete1126,'progress_delete',{update_id:updateId1126}],
    [adminPost1126,'admin/progress_post',{booking_id:bookingId,note:note1126,audience:'customer'}],
    [legacyPost1126,'progress_post',{booking_id:bookingId,note:note1126,visibility:'customer'}]
  ]){
    requestMethods1126=[];
    const response=await handler(genericRequest1126(route,body));
    assert.ok([403,409].includes(response.status),route+': '+await response.clone().text());
    assert.ok(requestMethods1126.every(m=>m==='GET'),'Protected task receipt mutation attempted');
  }
  assert.deepEqual(customerRows1126([{note:note1126,visibility:'customer',review_status:'approved'},{note:'Normal',visibility:'customer',review_status:'approved'}]).map(x=>x.note),['Normal']);
  private1126=false;requestMethods1126=[];
  const normal=await adminModerate1126(genericRequest1126('admin/progress_moderate',{entity:'update',id:updateId1126,action:'approve_customer'}));
  assert.equal(normal.status,200,await normal.clone().text());
  assert.equal(requestMethods1126.filter(m=>m==='PATCH').length,1);
}finally{globalThis.fetch=originalFetch;}
console.log('V11.26 private checklist history: generic posting, moderation, deletion and customer-feed exclusion verified.');
