import assert from 'node:assert/strict';
import {onRequestPost} from '../functions/api/admin/specialty_scope.js';
import {normalizeQuoteFirstRequest573} from '../assets/quote-first-intake-v573.js';
import {onRequestPost as review} from '../functions/api/admin/photo_estimate_uploads_save.js';
const uploadId=crypto.randomUUID();
let patches=0;
const origin='https://fixture.test',env={SUPABASE_URL:'https://storage.test',SUPABASE_SERVICE_ROLE_KEY:'fixture'};
const actor=crypto.randomUUID(),lead_id=crypto.randomUUID();
const payload={lead_id,scope:'Clean exterior, excluding decals',minutes:210,total_cents:42550,
  verified:true,capacity:'Two staff, one lift',safety:'Synthetic permissions and training checked'};
let reviewer=actor;
let lead,role='admin';
const saved=new Map(),original=global.fetch;
global.fetch=async(url,opts)=>{
  const u=new URL(url);
  if(u.pathname==='/rest/v1/staff_auth_sessions')return Response.json([{expires_at:new Date(Date.now()+60000).toISOString(),
    staff_user:{id:reviewer,role_code:role,is_active:true}}]);
  if(u.pathname==='/rest/v1/photo_estimate_uploads'){
    if(opts.method==='PATCH'){
      assert.equal(u.searchParams.get('lead_id'),'eq.'+lead_id);
      assert.equal(u.searchParams.get('booking_id'),'is.null');
      assert(!('lead_id' in JSON.parse(opts.body)));
      patches++;
    }
    return Response.json([{id:uploadId,bucket:'rosie-intake-private',lead_id,object_path:'photo-estimates/test_specialty-'+lead_id+'.jpg'}]);
  }
  if(u.pathname==='/rest/v1/public_inquiry_leads')return Response.json([lead]);
  if(u.pathname==='/rest/v1/quote_proposal_drafts'){
    if(u.searchParams.has('updated_at')){
      const row=saved.get(u.searchParams.get('id').slice(3));
      if(u.searchParams.get('status')!=='eq.'+row.status||u.searchParams.get('updated_at')!=='eq.'+row.updated_at)return Response.json([]);
      if(opts.method==='PATCH'){
        assert.equal(u.searchParams.get('created_by_staff_user_id'),'eq.'+actor);
        Object.assign(row,JSON.parse(opts.body));
      }
      return Response.json([row]);
    }
    if(opts.method!=='POST')return Response.json([saved.get(u.searchParams.get('id').slice(3))]);
    const draft=JSON.parse(opts.body);
    if(saved.has(draft.id))return new Response(null,{status:409});
    saved.set(draft.id,draft);
    return Response.json([draft],{status:201});
  }
  throw Error('Unexpected fixture call');
};
const send=(data,auth=true)=>onRequestPost({env,request:new Request(origin+'/api/admin/specialty_scope',{
  method:'POST',headers:{origin,'content-type':'application/json',cookie:auth?'rd_staff_session=test':''},
  body:JSON.stringify({...payload,...data})
})});
try{
  assert.equal((await send({},false)).status,403);
  role='detailer';assert.equal((await send({})).status,403);role='admin';
  for(const asset_type of ['marine','semi_truck','aircraft']){
    lead=normalizeQuoteFirstRequest573({asset_type,request_id:lead_id,out_of_water:true,aircraft_review_ack:true,
      dimensions:'6m',material:'test',requested_work:'wash',asset_condition:'dusty',service_area:'Simcoe',
      site_access:'yard',utilities:'power',full_name:'Synthetic Test',email:'fixture@example.org',contact_consent:true}).payload;
    const id=crypto.randomUUID();
    for(const change of [{total_cents:-1},{total_cents:2.3},{verified:false},{minutes:0},{capacity:''},{safety:''},
      {booking_id:id},{status:'accepted'},{package_code:'basic'}])assert.equal((await send({id,...change})).status,400);
    lead.status='closed';assert.equal((await send({id})).status,409);lead.status='new';
    lead.source_path='/book-custom';assert.equal((await send({id})).status,409);lead.source_path='/specialty-detailing/';
    for(let i=0;i<2;i++)assert.deepEqual(await (await send({id})).json(),
      {ok:true,id,status:'needs_review',delivered:false,booking_created:false,payment_taken:false});
    assert.equal((await send({id,minutes:300})).status,409);
    const row=saved.get(id);
    assert.match(row.body,/CAD 425\.50/);
    assert.equal(row.created_by_staff_user_id,actor);
    assert.equal(row.source,'specialty_scope_1214');
    assert.equal(row.booking_id,undefined);
    row.updated_at=new Date().toISOString();
    const decide=(extra={})=>onRequestPost({env,request:new Request(origin+'/api/admin/specialty_scope',{
      method:'POST',headers:{origin,'content-type':'application/json',cookie:'rd_staff_session=test'},
      body:JSON.stringify({lead_id,id,version:row.updated_at,decision:'approve',note:'Checked access and terms',...extra})
    })});
    assert.equal((await decide()).status,409);
    reviewer=crypto.randomUUID();
    assert.equal((await decide({version:'2020-01-01T00:00:00Z'})).status,409);
    assert.equal((await decide({decision:'send'})).status,400);
    role='senior_detailer';assert.equal((await decide()).status,403);role='admin';
    const revision=asset_type==='aircraft';
    const result=await (await decide({decision:revision?'revise':'approve'})).json();
    assert.equal(result.status,revision?'scope_revision':'scope_approved');
    assert.equal(result.delivered,false);
    assert.equal(row.updated_by_staff_user_id,reviewer);
    if(revision)assert.equal(row.terms_expires_at,null);
    else assert.equal(Date.parse(row.terms_expires_at)-Date.parse(row.updated_at),7*86400000);
    assert.equal((await decide()).status,409);
    reviewer=actor;
  }
  assert.equal(saved.size,3);
  const update=change=>review({env,request:new Request(origin+'/api/admin/photo_estimate_uploads_save',{
    method:'POST',headers:{origin,'content-type':'application/json',cookie:'rd_staff_session=test'},
    body:JSON.stringify({id:uploadId,lead_id,status:'reviewed',privacy_status:'approved_private',...change})
  })});
  for(const change of [{privacy_status:'approved_public'},{lead_id:crypto.randomUUID()},{booking_id:crypto.randomUUID()}])
    assert.equal((await update(change)).status,409);
  assert.equal((await update({})).status,200);
  assert.equal(patches,1);
  console.log('Specialty scope PASS: three categories, staff permissions, immutable retries, safety, price and capacity');
}finally{global.fetch=original;}
