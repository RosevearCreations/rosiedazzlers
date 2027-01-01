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
import {onRequestPost} from '../functions/api/admin/demo_garage_v1134.js';
import {replay1134} from '../functions/api/_lib/demo-replay-v1134.js';
test('isolated reset, replay and capacity',()=>{
 const data=replay1134();
 assert.deepEqual(data,replay1134());
 assert.deepEqual([data.profiles.length,data.history.length,data.bookings.length,data.scenarios.length],[30,240,90,8]);
 assert.equal(data.scenarios.filter(x=>x.pass).length,8);
 assert.equal(data.bookings.filter(x=>x.outcome==='Capacity released').length,30);
 assert.equal(data.bookings.filter(x=>x.outcome==='Quote required').length,2);
});
test('admin session and plan ownership, matching vehicle, no side effects',async t=>{
 const {d:dataset,s:summary}=fixture();
 const id='dddddddd-dddd-4ddd-8ddd-dddddddddddd',plan='b'.repeat(64);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',png)).toString('hex');
 const media=dataset.media_selection[0];
 media.sha256=hash;media.dimensions='1x1';
 let linked=false,exposed=false,damaged=false;
 const admin={id,role_code:'admin',full_name:'Test',email:'test@fixture.invalid',is_active:true};
 let actor=admin,owned=true,write=false,queried=false;
 const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only'};
 t.mock.method(globalThis,'fetch',async(input,init={})=>{
   const u=new URL(input),table=u.pathname.split('/').pop();
   if((init.method||'GET')!=='GET'||u.origin!==env.SUPABASE_URL)write=true;
   if(table==='staff_auth_sessions')return Response.json([{id:'fixture',expires_at:'2030-01-01T00:00:00Z',revoked_at:null,staff_user:actor}]);
   if(table==='staff_users')return Response.json([actor]);
   queried=true;
   if(table==='rosie_demo_release_v1110'||table==='rosie_demo_stage_v119'){
     if(!owned||u.searchParams.get('actor_id')!=='eq.'+id||u.searchParams.get('plan_id')!=='eq.'+plan)return Response.json([]);
     return Response.json([{manifest_sha256:'a'.repeat(64),media_count:1102,dataset,summary}]);
   }
   if(table==='rosie_demo_photo_v1110')return Response.json([{vehicle_id:linked?'RD-V001':'RD-V002'}]);
   if(table==='rosie_demo_receipt_v119')return Response.json([{object_key:plan+'/'+media.slot_id+'/'+hash+'.png',sha256:hash,byte_length:png.length}]);
   if(table==='rosie-demo-private-v119')return Response.json({id:table,public:exposed});
   if(table===hash+'.png')return new Response(damaged?Buffer.alloc(png.length):png);
   throw Error('Unexpected read');
 });
 const send=(data,origin='https://shop.invalid')=>onRequestPost({env,request:new Request('https://shop.invalid/api/admin/demo_garage_v1134',{method:'POST',headers:{origin,Cookie:'rd_staff_session=test','Content-Type':'application/json'},body:JSON.stringify(data)})});
 const input={mode:'imported',plan};
 assert.equal((await send(input,'https://other.invalid')).status,403);
 actor={...admin,role_code:'detailer'};
 assert.equal((await send(input)).status,403);
 actor=admin;
 assert.equal((await send({mode:'synthetic'})).status,200);
 assert.equal(queried,false);
 owned=false;
 assert.equal((await send(input)).status,409);
 owned=true;
 const data=await (await send(input)).json();
 assert.equal(data.photos.length,1102);
 assert.deepEqual(Object.keys(data.photos[0]),['slot_id','vehicle_id']);
 const slot=data.photos[0].slot_id;
 assert.equal((await send({...input,slot,vehicle:'RD-V002'})).status,404);
 assert.equal((await send({...input,slot,vehicle:'RD-V001'})).status,409);
 linked=true;
 const photo={...input,slot,vehicle:'RD-V001'};
 const ok=await send(photo);
 assert.equal(ok.status,200);
 assert.match(ok.headers.get('Cache-Control'),/no-store/);
 assert.deepEqual(Buffer.from(await ok.arrayBuffer()),png);
 exposed=true;
 assert.equal((await send(photo)).status,409);
 exposed=false;damaged=true;
 assert.equal((await send(photo)).status,409);
 assert.equal(write,false);
});

test('combined garage joins only complementary finalized plans of this admin',async t=>{
 const {d,s}=fixture(),id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
 const actor={id,role_code:'admin',full_name:'Test',email:'test@fixture.invalid',is_active:true};
 const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only'};
 const parts=[0,1].map(i=>{
   const split=items=>items.filter((_,j)=>j%2===i);
   const dataset=structuredClone({...d,slots:split(d.slots),media_selection:split(d.media_selection)});
   const n=dataset.slots.length;
   return {dataset,summary:{...s,ready_media:n,staged_media:n},manifest_sha256:String(i+1).repeat(64),plan_id:String(i+3).repeat(64),media_count:n};
 });
 let releases=parts,wrongScope=false;
 t.mock.method(globalThis,'fetch',async input=>{
   const u=new URL(input),table=u.pathname.split('/').pop();
   if(table==='staff_auth_sessions')return Response.json([{id:'fixture',expires_at:'2030-01-01T00:00:00Z',revoked_at:null,staff_user:actor}]);
   if(table==='staff_users')return Response.json([actor]);
   if(u.searchParams.get('actor_id')!=='eq.'+id)wrongScope=true;
   if(table==='rosie_demo_release_v1110')return Response.json(releases);
   if(table==='rosie_demo_stage_v119')return Response.json(parts.filter(p=>'eq.'+p.plan_id===u.searchParams.get('plan_id')));
   throw Error('Unexpected request');
 });
 const send=(extra={})=>onRequestPost({env,request:new Request('https://shop.invalid/api/admin/demo_garage_v1134',{method:'POST',headers:{origin:'https://shop.invalid',Cookie:'rd_staff_session=test'},body:JSON.stringify({mode:'combined',...extra})})});
 const result=await (await send()).json();
 assert.equal(result.photos.length,1102);
 assert.equal(result.fixtures.history.length,240);
 assert.equal(result.fixtures.profiles.length,30);
 const origins=new Map(result.photos.map(p=>[p.slot_id,p.plan]));
 for(const p of parts)for(const slot of p.dataset.slots)assert.equal(origins.get(slot.slot_id),p.plan_id);
 assert.equal((await send({slot:'anything'})).status,400);
 releases=parts.slice(0,1);
 assert.equal((await send()).status,409);
 releases=[parts[0],parts[0]];
 assert.equal((await send()).status,409);
 releases=parts;
 parts[1].dataset.vehicles[0].color='changed';
 assert.equal((await send()).status,409);
 assert.equal(wrongScope,false);
});

import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('private exercise isolates staff, verified photo pairs, sign-off and tip',async()=>{
 const nodes={},requests=[],fixtures=replay1134();
 let decodeFails=true;
 const element=()=>({value:'',naturalWidth:1,naturalHeight:1,async decode(){if(decodeFails)throw Error('Corrupt image');},children:[],replaceChildren(...items){this.children=items;this.value='';},
   add(o){this.children.push(o);if(!this.value)this.value=o.value;},append(o){this.children.push(o);}});
 const el=id=>nodes[id]??=element();
 const photos=['before','after'].map((phase,i)=>({vehicle_id:'RD-V001',slot_id:'RD-V001__detail_'+phase+'__wheel',plan:String(i+1).repeat(64)}));
 let fail=true;
 const fetch=async(url,opts)=>{
   assert.equal(url,'/api/admin/demo_garage_v1134');
   const input=JSON.parse(opts.body);
   requests.push(input);
   if(input.slot){
     if(fail)return new Response(null,{status:409});
     return new Response('fixture',{headers:{'content-type':'image/png'}});
   }
   return Response.json({source:input.mode,fixtures,photos:input.mode==='combined'?photos:[]});
 };
 vm.runInNewContext(readFileSync(new URL('../assets/demo-garage-v1134.js',import.meta.url),'utf8'),{
   document:{getElementById:el,createElement:element},window:{addEventListener(){}},URL,fetch,
   Option:class{constructor(text,value){this.value=value;}}
 });
 const click=()=>el('advance').onclick();
 await el('combined').onclick();
 el('worker').value='real';
 await click();assert.equal(el('trail').children.length,0);
 el('worker').value='DEMO-DETAILER-01';
 await click();await click();await click();
 assert.equal(el('trail').children.length,2);
 fail=false;
 await click();assert.equal(el('trail').children.length,2);
 assert.equal(el('picture').children.length,0);
 assert.match(el('job').textContent,/Retry/);
 decodeFails=false;
 await Promise.all([click(),click()]);
 assert.equal(el('trail').children.length,3);
 for(let i=0;i<4;i++)await click();
 assert.equal(el('tipBox').hidden,false);
 el('tip').value='-10';await click();assert.equal(el('trail').children.length,7);
 el('tip').value='10';await click();await click();
 assert.equal(el('trail').children.length,8);
 assert.match(el('trail').children[7].textContent,/CAD \$10 simulated/);
 assert.deepEqual(requests.slice(1).map(x=>x.plan),[photos[0].plan,photos[0].plan,photos[0].plan,photos[1].plan]);
 el('vehicle').value='RD-V002';el('vehicle').onchange();
 assert.equal(el('trail').children.length,0);assert.ok(el('advance').disabled);
 await el('sample').onclick();
 for(const v of fixtures.profiles){
   el('vehicle').value=v.vehicle_id;el('vehicle').onchange();
   for(let i=0;i<8;i++)await click();
   assert.equal(el('trail').children.length,['RD-V029','RD-V030'].includes(v.vehicle_id)?0:8);
 }
 assert.equal(requests.length,6);
 el('reset').onclick();assert.equal(el('workspace').hidden,true);
});

import {evaluateCapacity738,validBookingDate738} from '../functions/api/_lib/booking-capacity-v738.js';
test('availability rejects invalid calendar dates, protects uncertain active reservations and allows valid half-day split',async t=>{
 const nowMs=Date.parse('2026-12-30T18:00:00Z'),date='2027-01-02';
 for(const value of ['2027-02-29','2027-02-30','2027-04-31','0000-01-01','2027-00-01','2027-01-00']){
  assert.equal(validBookingDate738(value),false);
  assert.equal(evaluateCapacity738({date:value,nowMs}).ok,false);
 }
 assert.equal(validBookingDate738('2028-02-29'),true);
 const hold={id:'one',status:'pending',job_status:'scheduled',start_slot:'AM',duration_slots:1};
 const evaluate=(bookings,extras={})=>evaluateCapacity738({date,nowMs,bookings,...extras});
 for(const [rows,am,pm] of [[[hold],false,true],[[{...hold,start_slot:'PM'}],true,false],[[{...hold,duration_slots:2}],false,false],[[{...hold,start_slot:'legacy'}],false,false],[[{...hold,status:'cancelled'}],true,true]]){
  const r=evaluate(rows);assert.deepEqual([r.AM,r.PM],[am,pm]);
 }
 assert.ok(evaluate([{...hold,start_slot:'legacy'}]).reasons.includes('unrecognized_booking_hold'));
 assert.equal(evaluate([hold],{requestedStartSlot:'AM',requestedDurationSlots:2}).requested_fit,false);
 let calls=0;
 t.mock.method(globalThis,'fetch',async()=>{calls++;throw Error('invalid date must not reach a provider');});
 // Evaluate the actual Cloudflare handler with isolated dependency stubs: its
 // production JSON module imports are bundled by Cloudflare rather than Node.
 const source=readFileSync(new URL('../functions/api/availability.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace(/^export /gm,'');
 const ctx=vm.createContext({validBookingDate738, evaluateCapacity738, Response, URL, fetch:globalThis.fetch,
  loadEditableSetting:async()=>({value:{}}),serviceHeaders:()=>({}),loadPricingCatalog:async()=>({}),
  buildCapacityCalendarIntelligence:()=>({}),resolveTravelContext:()=>null});
 vm.runInContext(source,ctx);
 const handler=vm.runInContext('onRequestGet',ctx);
 const r=await handler({request:new Request('https://fixture.invalid/api/availability?date=2027-02-30'),env:{}});
 assert.equal(r.status,400);assert.equal(calls,0);
 const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only'};
 for(const table of ['date_blocks','slot_blocks','bookings']){
  ctx.fetch=async(url)=>{const path=new URL(url).pathname;return Response.json(path.endsWith('/'+table)?{unexpected:true}:[]);};
  const res=await handler({request:new Request('https://fixture.invalid/api/availability?date=2027-01-02'),env});
  assert.equal(res.status,502);
 }
});
