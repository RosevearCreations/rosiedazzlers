import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalSlots,canonicalVehicle,validatePlan,verifyPng} from '../assets/rosie-demo-import-v119.mjs';
import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
function fixture(){
 const d={dataset_id:'RD-IMG-001-V11.7-DEMO',synthetic:true,publication:'private_demo_only',import_policy:{private_demo_only:true,requires_isolated_demo_workspace:true,rejected_or_unreviewed_media_excluded:true,no_claim_of_actual_service:true,ready_media_only:true,live_import_performed:false,notifications:false,billing:false,public_gallery:false,plate_and_reference_review_required:false},accounts:[],locations:[],vehicles:[],service_scenarios:[],slots:[],media_selection:[]};
 for(let i=1;i<=30;i++){const k=canonicalVehicle(i);if(!d.accounts.some(x=>x.seed_id===k.customer_id)){d.accounts.push({seed_id:k.customer_id,synthetic:true,is_synthetic:true,visibility:'private_demo',email:k.customer_id.toLowerCase()+'@example.invalid',phone:null,service_location_id:k.location_id,login_enabled:false,marketing_opt_in:false,sms_opt_in:false,payment_enabled:false,send_notifications:false});d.locations.push({seed_id:k.location_id,is_synthetic:true,visibility:'private_demo',address:null});}
 d.vehicles.push({seed_id:k.vehicle_id,is_synthetic:true,account_id:k.customer_id,location_id:k.location_id,service_id:k.service_id,vehicle_name:k.name,contact_email:k.customer_id.toLowerCase()+'@example.invalid',contact_phone:null,alternate_service_address:null,text_updates_opt_in:false,live_updates_opt_in:false,save_billing_on_file:false,auto_schedule_opt_in:false});
 d.service_scenarios.push({seed_id:k.service_id,vehicle_id:k.vehicle_id,account_id:k.customer_id,synthetic:true,visibility:'private_demo',price_cad:null,payment_status:'not_applicable_demo',marketing_approved:false,operational_evidence:false,send_notification:false});
 for(const slot of canonicalSlots(i)){const [vehicle_id,phase,view]=slot.split('__');d.slots.push({slot_id:slot,vehicle_id,phase,view,account_id:k.customer_id,location_id:k.location_id,service_id:k.service_id});d.media_selection.push({slot_id:slot,vehicle_id,phase,view,customer_id:k.customer_id,location_id:k.location_id,service_id:k.service_id,synthetic:true,public:false,status:'verified_private_demo',owner_visual_acceptance:true,plate_review_required:false,reference_review_required:false,sha256:d.slots.length.toString(16).padStart(64,'0'),source_path:'photos/'+vehicle_id+'/'+slot+'.png',dimensions:'768x384'});}
 }
 return {d,s:{stage_complete:true,private_demo_only:true,live_import_performed:false,file_errors:0,ready_media:1102,staged_media:1102,customers:24,locations:24,vehicles_assets:30,service_scenarios:30,manifest_slots:1102}};
}
test('canonical full and subset validation',()=>{const {d,s}=fixture();assert.equal(validatePlan(d,s).ready_media,1102);d.media_selection=d.media_selection.filter((m,i)=>d.media_selection.findIndex(x=>x.vehicle_id===m.vehicle_id)===i);d.slots=d.slots.filter(x=>d.media_selection.some(m=>m.slot_id===x.slot_id));s.ready_media=s.staged_media=30;assert.equal(validatePlan(d,s).ready_media,30);});
test('reject unsafe and stale contracts',()=>{for(const change of [(d,s)=>d.accounts[0].login_enabled=true,(d,s)=>d.media_selection[0].public=true,(d,s)=>d.media_selection[0].plate_review_required=true,(d,s)=>d.media_selection[0].sha256=d.media_selection[1].sha256,(d,s)=>d.media_selection[0].source_path='../escape.png',(d,s)=>d.vehicles[0].account_id='RD-C024',(d,s)=>d.media_selection[0].slot_id='RD-V001__garage__imaginary',(d,s)=>s.stage_complete=false]){const {d,s}=fixture();change(d,s);assert.throws(()=>validatePlan(d,s));}});
test('PNG header dimensions and exact hash',async()=>{const b=new Uint8Array(45);b.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,3,0,0,0,1,128]);const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');assert.equal(await verifyPng(b,{width:768,height:384,sha256}),true);await assert.rejects(()=>verifyPng(b,{width:769,height:384,sha256}));b[30]=1;await assert.rejects(()=>verifyPng(b,{width:768,height:384,sha256}));});

import {onRequestPost as stagePost} from '../functions/api/admin/demo_import_stage_v119.js';
import {deflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const hashHex=b=>createHash('sha256').update(b).digest('hex');
function realPng(){
 const crc=b=>{let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;}return (c^0xffffffff)>>>0;};
 const chunk=(name,data)=>{const b=Buffer.concat([Buffer.from(name),data]),l=Buffer.alloc(4),c=Buffer.alloc(4);l.writeUInt32BE(data.length);c.writeUInt32BE(crc(b));return Buffer.concat([l,b,c]);};
 const h=Buffer.alloc(13);h.writeUInt32BE(2,0);h.writeUInt32BE(1,4);h[8]=8;h[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h),chunk('IDAT',deflateSync(Buffer.from([0,255,0,0,0,0,255]))),chunk('IEND',Buffer.alloc(0))]);
}
test('staging endpoint: session and origin isolation, retry/readback, bucket safety and full receipt pagination (mock transport)',async t=>{
 const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-only-key',STAFF_SESSION_SECRET:'fixture-only-secret'};
 const actor='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002', origin='https://fixture-app.invalid';
 const admin={id:actor,role_code:'admin',is_active:true},detailer={id:other,role_code:'detailer',is_active:true};
 const tokenActors=new Map([[hashHex('admin-token'),admin],[hashHex('detailer-token'),detailer],[hashHex('other-token'),{...admin,id:other}]]);
 const {d,s}=fixture(),png=realPng(),first=d.media_selection[0];first.sha256=hashHex(png);first.dimensions='2x1';
 const plans=new Map(),receipts=new Map(),objects=new Map();let safe=true,exists=false,createdCount=0,putCount=0,loseReceipt=true,pages=[];
 const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json'}});
 const eq=(u,key)=>u.searchParams.get(key)?.slice(3);
 t.mock.method(globalThis,'fetch',async (input,init={})=>{
  const u=new URL(input),method=init.method||'GET',p=u.pathname;
  assert.equal(u.origin,env.SUPABASE_URL);
  assert.equal(new Headers(init.headers).get('apikey'),env.SUPABASE_SERVICE_ROLE_KEY);
  if(p==='/rest/v1/staff_auth_sessions'){
   const a=tokenActors.get(eq(u,'token_hash'));return json(a?[{id:'fixture-session',expires_at:new Date(Date.now()+60000).toISOString(),staff_user:a}]:[]);
  }
  if(p==='/rest/v1/staff_users')return json(eq(u,'id')===actor?[admin]:[]);
  if(p==='/storage/v1/bucket/rosie-demo-private-v119')return exists?json({id:'rosie-demo-private-v119',public:!safe,allowed_mime_types:['image/png'],file_size_limit:20971520}):json({statusCode:'404'},404);
  if(p==='/storage/v1/bucket'&&method==='POST'){createdCount++;assert.deepEqual(JSON.parse(init.body),{id:'rosie-demo-private-v119',name:'rosie-demo-private-v119',public:false,file_size_limit:20971520,allowed_mime_types:['image/png']});exists=true;return json({},201);}
  if(p==='/rest/v1/rosie_demo_stage_v119'){
   if(method==='POST'){const row=JSON.parse(init.body);if(!plans.has(row.plan_id))plans.set(row.plan_id,row);return json([row],201);}
   const row=plans.get(eq(u,'plan_id'));return json(row&&row.actor_id===eq(u,'actor_id')?[row]:[]);
  }
  if(p==='/rest/v1/rosie_demo_receipt_v119'){
   if(method==='POST'){const row=JSON.parse(init.body),key=row.plan_id+'/'+row.slot_id;if(!receipts.has(key))receipts.set(key,row);if(loseReceipt){loseReceipt=false;return json({},503);}return json([row],201);}
   const rows=[...receipts.values()].filter(r=>r.plan_id===eq(u,'plan_id')&&(!u.searchParams.has('slot_id')||r.slot_id===eq(u,'slot_id'))).sort((a,b)=>a.slot_id.localeCompare(b.slot_id));
   if(u.searchParams.has('offset')){const offset=Number(u.searchParams.get('offset'));pages.push(offset);return json(rows.slice(offset,offset+Number(u.searchParams.get('limit'))));}return json(rows);
  }
  if(p.startsWith('/storage/v1/object/rosie-demo-private-v119/')){
   if(method==='POST'){putCount++;assert.equal(new Headers(init.headers).get('x-upsert'),'false');if(objects.has(p))return json({},409);objects.set(p,Buffer.from(init.body));return json({},201);}
   return objects.has(p)?new Response(objects.get(p)):json({},404);
  }
  throw Error('Unexpected fixture route '+p);
 });
 const call=async(action,{token='admin-token',headers={},params={},body='{}',type='application/json'}={})=>{
  const h={'Origin':origin,'Content-Type':type,...(token?{Cookie:'rd_staff_session='+token}:{}),...headers};
  const response=await stagePost({env,request:new Request(origin+'/api/admin/demo_import_stage_v119?'+new URLSearchParams({action,...params}),{method:'POST',headers:h,body})});
  return {status:response.status,data:await response.json()};
 };
 assert.equal((await call('open',{token:null})).status,401);
 assert.equal((await call('open',{token:null,headers:{'x-staff-user-id':actor}})).status,403);
 assert.equal((await call('open',{token:'detailer-token'})).status,403);
 assert.equal((await call('open',{headers:{Origin:'https://wrong.invalid'}})).status,403);
 const confirm=JSON.stringify({confirm:'create_private_demo_bucket'});
 assert.equal((await call('provision',{token:'detailer-token',body:confirm})).status,403);
 assert.equal((await call('provision')).status,400);
 assert.equal((await call('provision',{body:confirm})).data.created,true);
 assert.equal((await call('provision',{body:confirm})).data.created,false);
 assert.equal(createdCount,1);
 safe=false;assert.equal((await call('provision',{body:confirm})).status,503);assert.equal(createdCount,1);
 const payload=JSON.stringify({dataset:d,summary:s});safe=false;
 assert.equal((await call('open',{body:payload})).status,503);safe=true;
 const open=await call('open',{body:payload});assert.equal(open.status,200);const plan=open.data.plan_id;
 assert.equal((await call('open',{body:payload})).data.plan_id,plan);assert.equal(plans.size,1);
 const resumeBody=JSON.stringify({manifest_sha256:open.data.manifest_sha256});
 assert.equal((await call('resume',{body:resumeBody,token:null})).status,401);
 assert.equal((await call('resume',{body:resumeBody,token:'other-token'})).status,404);
 assert.equal((await call('resume',{body:JSON.stringify({manifest_sha256:'bad'})})).status,400);
 const resume=await call('resume',{body:resumeBody});assert.equal(resume.status,200);assert.equal(resume.data.plan_id,plan);assert.equal(resume.data.ready_media,1102);assert.equal(plans.size,1);
 assert.equal((await call('status',{token:'other-token',params:{plan}})).status,404);
 const upload={params:{plan,slot:first.slot_id},body:png,type:'image/png'};
 assert.equal((await call('upload',{...upload,body:Buffer.from('invalid')})).status,400);
 assert.equal((await call('upload',upload)).status,503);
 assert.equal((await call('upload',upload)).status,200);assert.equal(putCount,1);
 const status=await call('status',{params:{plan}});assert.equal(status.data.verified,1);assert.equal(status.data.all_staged,false);
 safe=false;assert.equal((await call('status',{params:{plan}})).status,503);safe=true;
 // Seed synthetic receipt metadata only to exercise API pagination; not storage proof.
 for(const f of validatePlan(d,s).files){const key=plan+'/'+f.slot_id;if(!receipts.has(key))receipts.set(key,{plan_id:plan,slot_id:f.slot_id,sha256:f.sha256,object_key:key+'/'+f.sha256+'.png',byte_length:80});}
 pages=[];const full=await call('status',{params:{plan}});assert.equal(full.status,200);assert.equal(full.data.verified,1102);assert.equal(full.data.all_staged,true);assert.deepEqual(pages,[0,250,500,750,1000]);
 const bad=receipts.get(plan+'/'+first.slot_id);bad.byte_length=1;
 assert.equal((await call('status',{params:{plan}})).status,503);
});
