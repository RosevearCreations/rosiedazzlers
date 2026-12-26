import assert from 'node:assert/strict';
import test from 'node:test';
import {validateReport} from '../functions/api/_lib/handover938.js';
import {onRequestPost} from '../functions/api/progress/handover938.js';

const before={id:'a',stage:'arrival',hash:'1'},after={id:'b',stage:'final',hash:'2'};
const pair={mode:'pair',before:'a',after:'b',note:'Salt removed',care:'Allow carpet to dry'};
const skip={mode:'skip',note:'Customer requested no photo'};
test('three views require stage-correct distinct originals or an explicit reason',()=>{
  assert.equal(validateReport([pair,skip,skip],[before,after]).length,3);
  for(const input of [[pair],[pair,pair,skip],[{...pair,care:''},skip,skip],[{mode:'skip',note:''},skip,skip]])
    assert.equal(validateReport(input,[before,after]),null);
  assert.equal(validateReport([pair,skip,skip],[before,{...after,hash:'1'}]),null);
  assert.equal(validateReport([pair,skip,skip],[before,{...after,stage:'arrival'}]),null);
});
test('private link, revision and independent choices govern access',async t=>{
  const reportId='11111111-1111-4111-8111-111111111111',operation='22222222-2222-4222-8222-222222222222',choiceId='33333333-3333-4333-8333-333333333333';
  let active=true,report={id:reportId,payload:{views:[skip,skip,skip]}},saved=null;
  t.mock.method(globalThis,'fetch',async(input,opts)=>{
    const url=new URL(input);
    if(url.pathname.endsWith('/bookings')){
      assert.equal(url.searchParams.get('progress_enabled'),'eq.true');
      assert.equal(url.searchParams.get('progress_token'),'eq.token');
      return Response.json(active?[{id:'job'}]:[]);
    }
    if(url.pathname.endsWith('rosie942_save_handover')){const p=JSON.parse(opts.body);if(p.p_expected_report!==report.id)return Response.json({state:'stale_report'});if(saved&&p.p_expected_choice!==saved.id)return Response.json({state:'stale_choices'});saved={id:choiceId,payload:p.p_payload};return Response.json({state:'saved',id:choiceId});}
    assert.ok(url.pathname.endsWith('booking_events'));
    return Response.json(url.searchParams.get('event_type').includes('report')?[report]:saved?[saved]:[]);
  });
  const send=(fields)=>onRequestPost({env:{SUPABASE_URL:'https://db.test',SUPABASE_SERVICE_ROLE_KEY:'test'},request:new Request('https://shop.test/api/progress/handover938',{method:'POST',headers:{Origin:'https://shop.test'},body:JSON.stringify({token:'token',...fields})})});
  assert.equal((await (await send({action:'read'})).json()).views,null);
  const choices={action:'save',report:reportId,expectedChoice:null,requestId:operation,viewPhotos:false,maintenance:true,reminders:false,promotionContact:false};
  assert.equal((await send({...choices,report:'old'})).status,409);
  assert.equal((await send({...choices,reminders:undefined})).status,409);
  assert.equal((await send(choices)).status,200);
  assert.deepEqual(saved.payload,{report:reportId,viewPhotos:false,maintenance:true,reminders:false,promotionContact:false});
  assert.equal((await send({...choices,requestId:'44444444-4444-4444-8444-444444444444'})).status,409);
  const subscribe={...choices,expectedChoice:choiceId,requestId:'55555555-5555-4555-8555-555555555555',reminders:true};
  const optedIn=await send(subscribe);
  assert.equal(optedIn.status,200);
  assert.deepEqual((await optedIn.json()).choices,{viewPhotos:false,maintenance:true,reminders:true,promotionContact:false});
  const unsubscribe={...subscribe,requestId:'66666666-6666-4666-8666-666666666666',reminders:false};
  const optedOut=await send(unsubscribe);
  assert.equal(optedOut.status,200);
  assert.deepEqual((await optedOut.json()).choices,{viewPhotos:false,maintenance:true,reminders:false,promotionContact:false});
  assert.equal((await send({...unsubscribe,requestId:'77777777-7777-4777-8777-777777777777',maintenance:false})).status,200);
  assert.equal(saved.payload.maintenance,false);
  report={id:'withdrawn',payload:{withdrawn:true}};
  assert.equal((await (await send({action:'read'})).json()).available,false);
  active=false;assert.equal((await send(choices)).status,404);
});
test('only clear originals with current consent are signed for private viewing',async t=>{
  const {customerReport}=await import('../functions/api/_lib/handover938.js');
  const media=[before,after].map(m=>({...m,storage_path:'jobs/job/v747/'+m.stage+'/'+m.id,storage_bucket:'private',created_at:'2026-01-01'}));
  let sensitive=false,signs=0;
  t.mock.method(globalThis,'fetch',async(input,opts)=>{
    const url=new URL(input);
    if(url.pathname.includes('/object/sign/')){signs++;assert.equal(JSON.parse(opts.body).expiresIn,60);return Response.json({signedURL:'/example'});}
    assert.equal(url.searchParams.get('booking_id'),'eq.job');
    if(url.pathname.endsWith('jobsite_intake')) return Response.json([{updated_at:'rev'}]);
    if(url.pathname.endsWith('job_media')) return Response.json(media);
    if(url.searchParams.get('event_type')==='eq.detailer_onsite_setup_v746') return Response.json([{id:'permission',event_type:'detailer_onsite_setup_v746',payload:{intake_revision:'rev',photo_consent:'internal_job_evidence'}}]);
    return Response.json(media.map(m=>({payload:{job_media_id:m.id,privacy_review:{finding:sensitive?'sensitive_private':'clear',faces_plates_addresses_checked:true},original_sha256:m.hash.repeat(64),original_storage_path:m.storage_path,original_storage_bucket:'private',authentic_stage:m.stage,consent_receipt_id:'permission',consent_intake_revision:'rev'}})));
  });
  const show=()=>customerReport({SUPABASE_URL:'https://db.test',SUPABASE_SERVICE_ROLE_KEY:'test'},'job',{payload:{views:[pair,skip,skip]}});
  const result=await show();assert.equal(result[0].view,'Driver’s footwell');assert.equal(result[0].care,pair.care);assert.equal(result[1].skipped,skip.note);assert.equal(signs,2);
  sensitive=true;assert.equal(await show(),null);assert.equal(signs,2);
});


test('offline recovery consent identifies only the current persisted onsite receipt',async()=>{
  const {currentConsentReceipt941}=await import('../functions/api/detailer/onsite_setup_v746.js');
  const id='11111111-1111-4111-8111-111111111111', rev='2026-01-10T13:00:00.000Z';
  const intake={updated_at:rev};
  const receipt={id,created_at:rev,event_type:'detailer_onsite_setup_v746',payload:{intake_revision:rev,photo_consent:'internal_job_evidence'}};
  assert.deepEqual(currentConsentReceipt941({intake,receipt}),{id,created_at:rev,intake_revision:rev,photo_consent:'internal_job_evidence',site_safety_review:null,extra_bag_fee_acknowledged:false});
  for(const decision of ['clear','hold']) assert.equal(currentConsentReceipt941({intake,receipt:{...receipt,payload:{...receipt.payload,site_safety_review:decision}}}).site_safety_review,decision);
  assert.equal(currentConsentReceipt941({intake:{updated_at:'2026-01-10T14:00:00.000Z'},receipt}),null);
  assert.equal(currentConsentReceipt941({intake,receipt:{...receipt,id:null}}),null);
  assert.equal(currentConsentReceipt941({intake,receipt:null}),null);
  assert.equal(currentConsentReceipt941({intake,receipt:{...receipt,event_type:'other'}}),null);
  assert.equal(currentConsentReceipt941({intake,receipt:{...receipt,payload:{...receipt.payload,photo_consent:'declined'}}}).photo_consent,'declined');
});


test('Build 941 recovery requires exact current private consent',async()=>{
 const {consentMatches941}=await import('../assets/offline-original-v941.mjs');
 const id='33333333-3333-4333-8333-333333333333',revision='2026-01-10T13:00:00.000Z';
 const metadata={consent_receipt_id:id,consent_revision:revision};
 const receipt={id,intake_revision:revision,photo_consent:'internal_job_evidence'};
 assert.equal(consentMatches941(metadata,receipt),true);
 for(const changed of [null,{...receipt,photo_consent:'declined'},{...receipt,intake_revision:'2026-01-10T13:01:00.000Z'},{...receipt,id:'44444444-4444-4444-8444-444444444444'},{...receipt,id:'invalid'}])assert.equal(consentMatches941(metadata,changed),false);
});


test('Build 941 upload locks inputs and snapshots capture metadata before asynchronous transfer',async()=>{
 const {readFileSync}=await import('node:fs');
 const source=readFileSync(new URL('../apps/detailer/live-job-module.js',import.meta.url),'utf8');
 const upload=source.slice(source.indexOf('  async function upload(fileOverride'),source.indexOf('  async function enableProgress'));
 assert.match(upload,/uploadBusy941=true;setControls\(\)/);
 assert.match(upload,/const captureStage=stage\(\),retention=.*caption=/);
 assert.match(upload,/retention_policy:retention,visibility:'internal',stage:captureStage/);
 assert.match(upload,/retention_policy:retention,stage:captureStage,caption/);
 assert.match(upload,/await directPut\(signed.upload_url,file\);\s*if\(!current941\(captureScope\)\)return/);
});
