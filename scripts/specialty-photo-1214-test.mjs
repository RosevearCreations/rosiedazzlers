import assert from 'node:assert/strict';
import {onRequestPost as sign} from '../functions/api/specialty_photo_sign.js';
import {onRequestPost as submit} from '../functions/api/quote_first_request.js';
import {onRequestGet as preview} from '../functions/api/admin/specialty_photo.js';
const env={SPECIALTY_PRIVATE_PHOTO_ENABLED:'true',PUBLIC_PHOTO_ESTIMATE_UPLOADS_ENABLED:'true',
  QUOTE_FIRST_INTAKE_ENABLED:'true',QUOTE_FIRST_TURNSTILE_SITE_KEY:'fixture',QUOTE_FIRST_TURNSTILE_SECRET:'fixture',
  SUPABASE_URL:'https://storage.test',SUPABASE_SERVICE_ROLE_KEY:'fixture'};
const origin='https://fixture.test',request_id=crypto.randomUUID(),bucket='rosie-intake-private';
const post=(fn,body,config=env)=>fn({env:config,request:new Request(origin+'/api/test',{method:'POST',
  headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)})});
let row,lead,isPublic=false,loseLink=true,bytes=321,updates=0;
const original=global.fetch;
global.fetch=async(url,opts={})=>{
  const u=new URL(url),path=u.pathname;
  if(u.hostname==='challenges.cloudflare.com')return Response.json({success:true,hostname:'fixture.test'});
  assert.equal(u.origin,env.SUPABASE_URL);
  if(path==='/rest/v1/staff_auth_sessions')return Response.json([{expires_at:new Date(Date.now()+60000).toISOString(),
    staff_user:{id:crypto.randomUUID(),role_code:'admin',is_active:true}}]);
  if(path.startsWith('/storage/v1/object/authenticated/')&&opts.method!=='HEAD')
    return new Response(new Uint8Array(bytes),{headers:{'content-type':'image/jpeg','content-length':String(bytes)}});
  if(path==='/storage/v1/bucket/'+bucket)return Response.json({id:bucket,public:isPublic});
  if(path.startsWith('/storage/v1/object/upload/sign/'))return Response.json({signedURL:path.slice(11)+'?token=test'});
  if(opts.method==='HEAD')return new Response(null,{headers:{'content-type':'image/jpeg','content-length':String(bytes)}});
  if(path==='/rest/v1/photo_estimate_uploads'){
    if(opts.method==='POST'){
      row={...JSON.parse(opts.body),privacy_status:'pending_review',lead_id:null,booking_id:null};
      return new Response(null,{status:201});
    }
    if(opts.method==='PATCH'){
      assert.equal(u.searchParams.get('lead_id'),'is.null');
      assert.equal(u.searchParams.get('booking_id'),'is.null');
      assert.equal(u.searchParams.get('upload_proof_hash'),'eq.'+row.upload_proof_hash);
      assert.equal(u.searchParams.get('object_path'),'eq.'+row.object_path);
      if(loseLink){loseLink=false;return Response.json([]);}
      Object.assign(row,JSON.parse(opts.body)); updates++;
    }
    return Response.json([row]);
  }
  if(path==='/rest/v1/public_inquiry_leads'){
    if(opts.method!=='POST')return Response.json([lead]);
    if(lead)return new Response(null,{status:409});
    lead=JSON.parse(opts.body);
    return new Response(null,{status:201});
  }
  throw Error('Unexpected synthetic request');
};
try{
  const input={request_id,size:321,photo_consent:true};
  assert.equal((await post(sign,input,{...env,SPECIALTY_PRIVATE_PHOTO_ENABLED:'false'})).status,503);
  assert.equal((await post(sign,{...input,photo_consent:false})).status,400);
  assert.equal((await post(sign,{...input,size:4194305})).status,400);
  isPublic=true;
  assert.equal((await post(sign,input)).status,503);
  isPublic=false;
  const signed=await (await post(sign,input)).json();
  assert.equal(signed.ok,true);
  assert.equal(row.media_url,'storage://'+bucket+'/'+row.object_path);
  assert(!JSON.stringify(row).includes(signed.proof));
  const photo_receipt={intake_id:signed.intake_id,proof:signed.proof};
  const data={request_id,photo_receipt,photo_consent:true,turnstile_token:'fixture',asset_type:'marine',
    out_of_water:true,dimensions:'6 m',material:'fibreglass',requested_work:'hull wash',asset_condition:'light marks',
    service_area:'Port Dover',site_access:'dry dock',utilities:'power',full_name:'Synthetic Test',email:'test@example.org',contact_consent:true};
  const send=changes=>post(submit,{...data,...changes});
  assert.equal((await send({photo_consent:false})).status,400);
  assert.equal((await send()).status,409);
  Object.assign(row,{status:'uploaded',verified_at:new Date().toISOString()});
  for(const change of [{lead_id:crypto.randomUUID()},{booking_id:crypto.randomUUID()},{privacy_status:'approved_public'},
    {bucket:'other'},{created_at:'2000-01-01'},{content_type:'video/mp4'}]){
    const old={...row};Object.assign(row,change);assert.equal((await send()).status,409);row=old;
  }
  assert.equal((await send({request_id:crypto.randomUUID()})).status,409);
  assert.equal((await send({photo_receipt:{...photo_receipt,proof:'0'.repeat(64)}})).status,409);
  isPublic=true;assert.equal((await send()).status,409);isPublic=false;
  bytes=320;assert.equal((await send()).status,409);bytes=321;
  assert.equal(lead,undefined);
  assert.equal((await send()).status,503);
  assert.match(lead.message,/Private review consent only/);
  assert(!JSON.stringify(lead).includes(signed.proof));
  assert.equal((await send({full_name:'Different User'})).status,409);
  for(let i=0;i<2;i++){
    const receipt=await (await send()).json();
    assert.equal(receipt.replay,true);
    assert.equal(receipt.private_photo_linked,true);
    assert.equal(receipt.intake_id,row.intake_id);
    assert.equal(receipt.booking_created,false);
    assert.equal(receipt.payment_taken,false);
  }
  assert.equal(row.lead_id,request_id);assert.equal(updates,1);
  const view=headers=>preview({env,request:new Request(origin+'/api/admin/specialty_photo?id='+request_id,{headers})});
  assert.equal((await view({})).status,403);
  const session={cookie:'rd_staff_session=synthetic'};
  const image=await view(session);
  assert.equal(image.status,200);
  assert.equal(image.headers.get('cache-control'),'private,no-store');
  row.privacy_status='rejected';
  assert.equal((await view(session)).status,404);
  console.log('Specialty photo consent, storage, proof, interrupted link and replay PASS');
}finally{global.fetch=original;}
