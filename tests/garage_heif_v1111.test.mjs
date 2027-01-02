import test from 'node:test';import assert from 'node:assert/strict';import {inspectHeif,prepareGarageFile} from '../assets/garage-heif-v1111.mjs';import {garageKey,garageURL,parseGarageURL} from '../functions/api/_lib/garage-private-v1111.js';
const box=(type,payload)=>{const b=Buffer.alloc(8);b.writeUInt32BE(8+payload.length);b.write(type,4);return Buffer.concat([b,payload]);};
const make=(w=3024,h=4032)=>{const d=Buffer.alloc(12);d.writeUInt32BE(w,4);d.writeUInt32BE(h,8);return Buffer.concat([box('ftyp',Buffer.from('heic\0\0\0\0mif1')),box('meta',Buffer.concat([Buffer.alloc(4),box('iprp',box('ipco',box('ispe',d)))]))]);};
test('bounded HEIF container',()=>{assert.deepEqual(inspectHeif(make()),[[3024,4032]]);assert.throws(()=>inspectHeif(make(20000,20000)));assert.throws(()=>inspectHeif(make().subarray(0,25)));assert.throws(()=>inspectHeif(Buffer.from('not an image')));});
test('HEIC fallback and correct JPEG name/MIME, standard format unchanged',async()=>{const native=async()=>{throw Error('unsupported')};const fallback=async()=>({width:4032,height:3024});const jpeg=async()=>new Blob([Uint8Array.of(255,216,255,217)],{type:'image/jpeg'});const r=await prepareGarageFile(new File([make()],'CAR.HEIC',{type:''}),{native,fallback,jpeg});assert.equal(r.name,'CAR.jpg');assert.equal(r.type,'image/jpeg');const j=new File([Uint8Array.of(255,216,255,217)],'a.jpg',{type:'image/jpeg'});assert.equal(await prepareGarageFile(j,{native,fallback,jpeg}),j);await assert.rejects(()=>prepareGarageFile(new File(['invalid'],'a.heif'),{native,fallback,jpeg}));});
test('owner/vehicle private reference isolation',()=>{const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002',c='00000000-0000-4000-8000-000000000003';const key=garageKey(a,b,c,'image/jpeg'),url=garageURL(key);assert.equal(parseGarageURL(url,a,b).key,key);assert.equal(parseGarageURL(url,b,b),null);assert.equal(parseGarageURL(url,a,c),null);assert.equal(parseGarageURL('https://external.invalid'+url,a,b),null);assert.equal(parseGarageURL(url+'&evil=1',a,b),null);});

import {onRequestGet} from '../functions/api/client/garage_media_v1111.js';
import {createHash} from 'node:crypto';
test('real private route denies anonymous, wrong owner, deleted or unlinked media and public bucket',async t=>{const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002',c='00000000-0000-4000-8000-000000000003',other='00000000-0000-4000-8000-000000000004';const key=garageKey(a,b,c,'image/jpeg'),path=garageURL(key);const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only'};const hash=x=>createHash('sha256').update(x).digest('hex');let linked=true,privateBucket=true,reads=0;const j=x=>new Response(JSON.stringify(x),{headers:{'Content-Type':'application/json'}});t.mock.method(globalThis,'fetch',async(input,init={})=>{const u=new URL(input);assert.equal(u.origin,env.SUPABASE_URL);if(u.pathname.endsWith('/customer_auth_sessions')){const id=u.searchParams.get('token_hash')==='eq.'+hash('owner')?a:other;return j([{id:'session',expires_at:new Date(Date.now()+60000).toISOString(),customer_profile:{id,is_active:true}}]);}if(u.pathname.endsWith('/customer_vehicle_media')){assert.equal(u.searchParams.get('customer_profile_id'),'eq.'+a);assert.equal(u.searchParams.get('is_deleted'),'eq.false');return j(linked?[{id:'media'}]:[]);}if(u.pathname.includes('/bucket/'))return j({id:'rosie-intake-private',public:!privateBucket,allowed_mime_types:['image/jpeg']});if(u.pathname.includes('/object/authenticated/')){reads++;return new Response(Uint8Array.of(255,216,255,217),{headers:{'Content-Type':'image/jpeg'}});}throw Error('Unexpected route '+u.pathname);});const call=token=>onRequestGet({request:new Request('https://fixture-app.invalid'+path,{headers:token?{Cookie:'rd_client_session='+token}:{}}),env});assert.equal((await call(null)).status,401);assert.equal((await call('other')).status,404);linked=false;assert.equal((await call('owner')).status,404);linked=true;privateBucket=false;assert.equal((await call('owner')).status,503);assert.equal(reads,0);privateBucket=true;const res=await call('owner');assert.equal(res.status,200);assert.equal(res.headers.get('Cache-Control'),'private, no-store');assert.equal(reads,1);});

import {boundedGarageDimensions,createGarageDecodeQueue,garageAnalysisFor} from '../assets/garage-heif-v1111.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

test('HEIF aggregate pixel budget and bounded canvas geometry',()=>{
 const d=Buffer.alloc(12);d.writeUInt32BE(8000,4);d.writeUInt32BE(6000,8);
 const container=n=>Buffer.concat([box('ftyp',Buffer.from('heic\0\0\0\0mif1')),
   box('meta',Buffer.concat([Buffer.alloc(4),box('iprp',box('ipco',Buffer.concat(Array.from({length:n},()=>box('ispe',d)))))]))]);
 assert.equal(inspectHeif(container(4)).length,4);
 assert.throws(()=>inspectHeif(container(5)),/Too many/);
 assert.deepEqual(boundedGarageDimensions(12000,1),[4096,1]);
 assert.deepEqual(boundedGarageDimensions(1,12000,160),[1,160]);
 assert.deepEqual(boundedGarageDimensions(4032,3024,160),[160,120]);
 assert.throws(()=>boundedGarageDimensions(12000,12000),/safe dimensions/);
});
test('HEIF conversions serialize and recover after queue saturation or decode failure',async()=>{
 const queue=createGarageDecodeQueue(2);let release,active=0,max=0;
 const gate=new Promise(r=>release=r);
 const first=queue(async()=>{active++;max=Math.max(max,active);await gate;active--;return 1;});
 const next=queue(async()=>{active++;max=Math.max(max,active);active--;throw Error('corrupt');});
 const third=queue(async()=>{active++;max=Math.max(max,active);active--;return 3;});
 const rejection=assert.rejects(next,/corrupt/);
 await assert.rejects(queue(async()=>4),/busy/);release();
 assert.equal(await first,1);await rejection;assert.equal(await third,3);
 assert.equal(await queue(async()=>4),4);assert.equal(max,1);
});
test('cache is keyed on actual file identity and current vehicle, role and photo state',()=>{
 const a=new File(['aa'],'photo.heic',{lastModified:1}),b=new File(['bb'],'photo.heic',{lastModified:1});
 const record={file:a,vehicleId:'one',role:'front',isFirstImage:true,meta:{media_kind:'photo'}};
 assert.deepEqual(garageAnalysisFor(record,a,'front','one',true),record.meta);
 for(const args of [[b,'front','one',true],[a,'back','one',true],[a,'front','two',true],[a,'front','one',false]])
   assert.equal(garageAnalysisFor(record,...args),null);
});
test('actual garage upload flow rejects stale selection and retries saved object without duplicate PUT',async()=>{
 const script=readFileSync(new URL('../assets/my-account-v296.js',import.meta.url),'utf8');
 const upload=script.slice(script.indexOf('async function uploadVehicleMediaOnce()'),script.indexOf('let garagePreviewRevision='));
 const selected=new File(['aa'],'photo.heic',{lastModified:1}),stale=new File(['bb'],'photo.heic',{lastModified:1}),
   derivative=new File([Uint8Array.of(255,216,255,217)],'photo.jpg',{type:'image/jpeg'});
 const fields={'#vehicleId':{value:'one'},'#vehMediaFile':{files:[selected]},'#vehMediaRole':{value:'front'},
   '#vehMediaAltText':{value:'Synthetic vehicle photo'},'#vehMediaTitle':{value:''},'#vehMediaCaption':{value:''},
   '#vehMediaUploadNote':{},'#vehicleForm':{hidden:false}};
 const meta={media_kind:'photo',media_width_px:1600,media_height_px:1200,media_orientation:'landscape'};
 let calls=[],analyzed=0,changeAt='',failSave=false;
 const c=vm.createContext({$:id=>fields[id],state:{activeVehicleId:'one',pendingVehicleMediaAnalysis:{file:stale,role:'front',vehicleId:'one',isFirstImage:true,meta:{error:'old file'}}},
   garagePendingUpload:null,garageAnalysisFor,prepareGarageFile:async()=>derivative,getVehiclePhotoRows:()=>[],
   analyzeSelectedMediaFile:async()=>{analyzed++;return meta},setNotice(){},refreshVehicleMediaGuidance(){},validateVehicleMediaSelection:()=>({ok:true}),
   renderVehicleMediaPreview(){},resetVehicleMediaPreview(){},loadDashboard:async()=>{},
   fetch:async(url,opts)=>{
     calls.push(url);
     if(url.endsWith('vehicle_media_upload_url')){
       if(changeAt==='sign')fields['#vehicleId'].value='two';
       return Response.json({ok:true,upload_url:'https://fixture.invalid/put',media_url:'/private',media_kind:'photo'});
     }
     if(url.endsWith('/put')){
       assert.equal(opts.body,derivative);
       if(changeAt==='put')fields['#vehicleId'].value='two';
       return new Response(null,{status:200});
     }
     assert.equal(JSON.parse(opts.body).vehicle_id,'one');
     return Response.json({ok:!failSave},{status:failSave?503:200});
   }});
 vm.runInContext(upload,c);
 const run=()=>vm.runInContext('uploadVehicleMediaOnce()',c);
 changeAt='sign';
 await assert.rejects(run(),/selection changed/);assert.equal(calls.length,1);assert.equal(analyzed,1);
 calls=[];fields['#vehicleId'].value='one';changeAt='put';
 await assert.rejects(run(),/selection changed/);assert.equal(calls.length,2);
 calls=[];fields['#vehicleId'].value='one';changeAt='';failSave=true;
 await run();assert.deepEqual(calls,['/api/client/vehicle_media_save']);
 calls=[];failSave=false;await run();assert.deepEqual(calls,['/api/client/vehicle_media_save']);
 assert.equal(c.garagePendingUpload,null);
});

import {garageImagePrefixMatches,verifyGarageImagePrefix} from '../functions/api/_lib/garage-private-v1111.js';
import {onRequestPost as saveGarage} from '../functions/api/client/vehicle_media_save.js';
test('server rejects mismatched image bytes before linking to garage; exact receipt retry and video remain compatible',async t=>{
 const owner='00000000-0000-4000-8000-000000000001',vehicle='00000000-0000-4000-8000-000000000002',token='00000000-0000-4000-8000-000000000003';
 let mime='image/jpeg',size=64,wrong=true,prior=false,rangeMode=true,rangeBad=false,reads=0,writes=0;
 const prefix=new Uint8Array(32);prefix.set([255,216,255,224,0,16,74,70,73,70,0,1]);
 const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only'};
 t.mock.method(globalThis,'fetch',async(input,options={})=>{
   const u=new URL(input);
   if(u.pathname.endsWith('/customer_auth_sessions'))return Response.json([{id:'session',expires_at:new Date(Date.now()+60000).toISOString(),customer_profile:{id:owner,is_active:true}}]);
   if(u.pathname.endsWith('/customer_vehicles'))return Response.json([{id:vehicle,customer_profile_id:owner}]);
   if(u.pathname.endsWith('/customer_vehicle_media')){
     if(options.method==='POST'){writes++;return Response.json([{id:'new',...JSON.parse(options.body)[0]}]);}
     return Response.json(u.searchParams.has('media_url')?(prior?[{id:'existing'}]:[]):[{id:'other',media_kind:'photo'}]);
   }
   if(u.pathname.includes('/bucket/'))return Response.json({id:'rosie-intake-private',public:false,allowed_mime_types:[mime],file_size_limit:40*1024*1024});
   if(u.pathname.includes('/object/authenticated/')){
     if(options.method==='HEAD')return new Response(null,{headers:{'content-type':mime,'content-length':String(size)}});
     assert.equal(options.headers.Range,'bytes=0-31');reads++;
     const bytes=wrong?new Uint8Array(32):prefix;
     return new Response(rangeMode?bytes:new Uint8Array([...bytes,...new Uint8Array(32)]),{status:rangeMode?206:200,headers:{
       'content-type':mime,...(rangeMode?{'content-range':rangeBad?'bytes 1-32/64':'bytes 0-31/64'}:{'content-length':'64'})}});
   }
   throw Error('Unexpected '+u.pathname);
 });
 const call=()=>saveGarage({env,request:new Request('https://fixture-app.invalid/api/client/vehicle_media_save',{method:'POST',
   headers:{Cookie:'rd_client_session=owner','Content-Type':'application/json'},body:JSON.stringify({vehicle_id:vehicle,media_url:garageURL(garageKey(owner,vehicle,token,mime)),media_kind:mime.startsWith('video/')?'video':'photo',media_width_px:1600,media_height_px:1200,alt_text:'Synthetic test photo',capture_role:'detail'})})});
 assert.equal((await call()).status,400);assert.equal(writes,0);
 wrong=false;rangeBad=true;assert.equal((await call()).status,400);assert.equal(writes,0);
 rangeBad=false;assert.equal((await call()).status,200);assert.equal(writes,1);
 rangeMode=false;assert.equal((await call()).status,200);assert.equal(writes,2);
 prior=true;assert.equal((await (await call()).json()).reused,true);assert.equal(reads,4);assert.equal(writes,2);
 prior=false;mime='video/mp4';assert.equal((await call()).status,200);assert.equal(reads,4);assert.equal(writes,3);
 assert.equal(garageImagePrefixMatches(prefix,'image/png'),false);
 const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1]);
 assert.equal(garageImagePrefixMatches(png,'image/png'),true);
 assert.equal(garageImagePrefixMatches(Buffer.from('RIFF0000WEBPVP8X'),'image/webp'),true);
 assert.equal(garageImagePrefixMatches(Buffer.from('RIFF0000WEBPxxxx'),'image/webp'),false);
});

test('private video range requests match the exact stored interval, deny malformed and cancel bad upstream responses',async t=>{
 const owner='00000000-0000-4000-8000-000000000001',vehicle='00000000-0000-4000-8000-000000000002',token='00000000-0000-4000-8000-000000000003';
 const path=garageURL(garageKey(owner,vehicle,token,'video/mp4'));
 const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only'};
 let mode='valid',reads=0,cancels=0;
 t.mock.method(globalThis,'fetch',async(input,options={})=>{
  const u=new URL(input);
  if(u.pathname.endsWith('/customer_auth_sessions'))return Response.json([{id:'session',expires_at:new Date(Date.now()+60000).toISOString(),customer_profile:{id:owner,is_active:true}}]);
  if(u.pathname.endsWith('/customer_vehicle_media'))return Response.json([{id:'media'}]);
  if(u.pathname.includes('/bucket/'))return Response.json({id:'rosie-intake-private',public:false,allowed_mime_types:['video/mp4']});
  if(u.pathname.includes('/object/authenticated/')){
   reads++;assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');
   let status=206,contentRange='bytes 10-19/100',len='10',mime='video/mp4';
   if(options.headers.Range==='bytes=-10')contentRange='bytes 90-99/100';
   if(options.headers.Range==='bytes=90-')contentRange='bytes 90-99/100';
   if(mode==='mismatch')contentRange='bytes 11-20/100';
   if(mode==='badLength')len='11';
   if(mode==='wrongMime')mime='text/html';
   if(mode==='unsatisfiable'){status=416;contentRange='bytes */100';}
   if(mode==='full'){status=200;contentRange=null;len='100';}
   const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(Number(len)));},cancel(){cancels++;}});
   return new Response(stream,{status,headers:{'Content-Type':mime,'Content-Length':len,...(contentRange?{'Content-Range':contentRange}:{})}});
  }
  throw Error('Unexpected path');
 });
 const call=range=>onRequestGet({env,request:new Request('https://fixture-app.invalid'+path,{headers:{Cookie:'rd_client_session=owner',...(range!==null?{Range:range}:{})}})});
 for(const value of ['bytes=-','bytes=-0','bytes=20-10','bytes=9999999999999999999-','bytes=0-1,3-4'])assert.equal((await call(value)).status,416);
 assert.equal(reads,0);
 for(const [value,expected] of [['bytes=10-19','bytes 10-19/100'],['bytes=-10','bytes 90-99/100'],['bytes=90-','bytes 90-99/100']]){
  const r=await call(value);assert.equal(r.status,206);assert.equal(r.headers.get('Content-Range'),expected);assert.equal(r.headers.get('Cache-Control'),'private, no-store');await r.body.cancel();
 }
 let baseline=cancels;
 for(const [m,status] of [['mismatch',502],['badLength',502],['wrongMime',404]]){mode=m;assert.equal((await call('bytes=10-19')).status,status);}
 mode='valid';assert.equal((await call(null)).status,502);
 mode='unsatisfiable';const unsat=await call('bytes=100-');assert.equal(unsat.status,416);assert.equal(unsat.headers.get('Content-Range'),'bytes */100');assert.equal(cancels-baseline,5);
 mode='full';const full=await call('bytes=10-19');assert.equal(full.status,200);await full.body.cancel();
});

import {mediaReceiptIdV1137,onRequestOptions as mediaOptions} from '../functions/api/client/vehicle_media_save.js';
test('same private object concurrent saves use one receipt; failed bay cover is reported, not overwritten on retry',async t=>{
 const owner='00000000-0000-4000-8000-000000000001',vehicle='00000000-0000-4000-8000-000000000002',token='00000000-0000-4000-8000-000000000003';
 const url=garageURL(garageKey(owner,vehicle,token,'image/jpeg')),id=await mediaReceiptIdV1137(url);
 assert.equal(id,await mediaReceiptIdV1137(url));assert.notEqual(id,await mediaReceiptIdV1137(url+'x'));assert.match(id,/^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
 assert.equal((await mediaOptions()).status,204);
 const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only'};
 let row=null,posts=0,patches=0,initialReads=0,release;
 const both=new Promise(resolve=>release=resolve);
 t.mock.method(globalThis,'fetch',async(input,opts={})=>{
  const u=new URL(input);
  if(u.pathname.endsWith('/customer_auth_sessions'))return Response.json([{id:'session',expires_at:new Date(Date.now()+60000).toISOString(),customer_profile:{id:owner,is_active:true}}]);
  if(u.pathname.endsWith('/customer_vehicles')){
   if(opts.method==='PATCH'){patches++;assert.equal(u.searchParams.get('garage_display_media_url'),'is.null');return Response.json([]);}
   return Response.json([{id:vehicle,customer_profile_id:owner,garage_display_media_url:null}]);
  }
  if(u.pathname.endsWith('/customer_vehicle_media')){
   if(opts.method==='POST'){posts++;const candidate=JSON.parse(opts.body)[0];assert.equal(candidate.id,id);if(row)return Response.json({}, {status:409});row=candidate;return Response.json([row]);}
   if(u.searchParams.has('media_url')){
    if(initialReads<2){initialReads++;if(initialReads===2)release();await both;return Response.json([]);}
    return Response.json(row?[row]:[]);
   }
   return Response.json([{id:'other',media_kind:'photo'}]);
  }
  if(u.pathname.includes('/bucket/'))return Response.json({id:'rosie-intake-private',public:false,allowed_mime_types:['image/jpeg']});
  if(u.pathname.includes('/object/authenticated/')){
   if(opts.method==='HEAD')return new Response(null,{headers:{'Content-Type':'image/jpeg','Content-Length':'64'}});
   const prefix=new Uint8Array(32);prefix.set([255,216,255,224,0,16,74,70,73,70,0,1]);
   return new Response(prefix,{status:206,headers:{'Content-Type':'image/jpeg','Content-Range':'bytes 0-31/64'}});
  }
  throw Error('Unexpected '+u.pathname);
 });
 const call=()=>saveGarage({env,request:new Request('https://fixture-app.invalid/api/client/vehicle_media_save',{method:'POST',headers:{Cookie:'rd_client_session=owner','Content-Type':'application/json'},body:JSON.stringify({vehicle_id:vehicle,media_url:url,media_kind:'photo',capture_role:'front',alt_text:'Synthetic vehicle front',media_width_px:1600,media_height_px:1200,set_as_garage:true})})});
 const responses=await Promise.all([call(),call()]);
 assert.deepEqual(responses.map(x=>x.status),[200,200]);
 const result=await Promise.all(responses.map(x=>x.json()));
 assert.equal(result.filter(x=>x.reused).length,1);assert.ok(result.every(x=>x.media.id===id&&x.garage_display_updated===false));
 assert.equal(posts,2);assert.equal(patches,1);
 const again=await (await call()).json();assert.equal(again.reused,true);assert.equal(again.garage_display_updated,false);assert.equal(posts,2);assert.equal(patches,1);
});

import {createCustomerSession,rotateCustomerSession,getCurrentCustomerSession,revokeCustomerSessionByToken} from '../functions/api/_lib/customer-session.js';
import {onRequestGet as authMe} from '../functions/api/client/auth_me.js';
import {onRequestPost as logout} from '../functions/api/client/auth_logout.js';
test('customer session rotation and logout require confirmed revocation and do not clear cookie during temporary outage',async t=>{
 const owner='00000000-0000-4000-8000-000000000001',sid='00000000-0000-4000-8000-000000000002';
 const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-only',CUSTOMER_SESSION_SECRET:'fixture-only'};
 const request=new Request('https://fixture-app.invalid/api/client/auth_me',{headers:{Cookie:'rd_client_session=fixture'}});
 const profile={id:owner,is_active:true},row={id:sid,expires_at:new Date(Date.now()+60000).toISOString(),updated_at:new Date().toISOString(),customer_profile:profile};
 let mode='fail',patches=0,posts=0,revoked=false;
 t.mock.method(globalThis,'fetch',async(input,opts={})=>{
  const url=new URL(input);
  assert.equal(url.origin,env.SUPABASE_URL);
  if(opts.method==='PATCH'){
   patches++;assert.equal(url.searchParams.get('revoked_at'),'is.null');
   if(mode==='fail')return Response.json({error:'private fixture diagnostic'}, {status:503});
   if(url.searchParams.has('id')){
    assert.equal(url.searchParams.get('customer_profile_id'),'eq.'+owner);
    if(revoked)return Response.json([]);
    revoked=true;return Response.json([{id:sid}]);
   }
   return new Response(null,{status:204});
  }
  if(opts.method==='POST'){
   posts++;const payload=JSON.parse(opts.body)[0];assert.equal(payload.customer_profile_id,owner);
   return Response.json(mode==='empty'?[]:[{id:'fresh',...payload}]);
  }
  if(mode==='readfail')return Response.json({error:'private fixture diagnostic'},{status:503});
  if(mode==='malformed')return Response.json({unexpected:true});
  if(mode==='revoked')return Response.json([{...row,revoked_at:new Date().toISOString()}]);
  if(mode==='expired')return Response.json([{...row,expires_at:'2000-01-01T00:00:00Z'}]);
  return Response.json([row]);
 });
 for(const m of ['expired','revoked']){mode=m;const current=await getCurrentCustomerSession({env,request});assert.equal(current.customer_profile,null);assert.match(current.clear_cookie,/Max-Age=0/);}
 for(const m of ['readfail','malformed']){mode=m;const me=await authMe({env,request});assert.equal((await me.json()).authenticated,false);assert.equal(me.headers.has('Set-Cookie'),false);}
 mode='fail';await assert.rejects(revokeCustomerSessionByToken({env,token:'fixture'}),/could not be confirmed/);
 const no=await logout({env,request});assert.equal(no.status,503);assert.equal(no.headers.has('Set-Cookie'),false);assert.doesNotMatch(await no.text(),/private fixture diagnostic/);
 await assert.rejects(rotateCustomerSession({env,request,currentSession:row,customerProfile:profile}),/could not be confirmed/);assert.equal(posts,0);
 mode='ok';const out=await Promise.allSettled([rotateCustomerSession({env,request,currentSession:row,customerProfile:profile}),rotateCustomerSession({env,request,currentSession:row,customerProfile:profile})]);assert.equal(out.filter(x=>x.status==='fulfilled').length,1);assert.equal(posts,1);
 const yes=await logout({env,request});assert.equal(yes.status,200);assert.match(yes.headers.get('Set-Cookie'),/Max-Age=0/);
 mode='empty';await assert.rejects(createCustomerSession({env,request,customerProfile:profile}),/receipt could not be confirmed/);
});
