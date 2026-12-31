import assert from 'node:assert/strict';
import {onRequestPost} from '../functions/api/admin/specialty_scope.js';
import {normalizeQuoteFirstRequest573} from '../assets/quote-first-intake-v573.js';
import {onRequestPost as review} from '../functions/api/admin/photo_estimate_uploads_save.js';
import {onRequestPost as publish} from '../functions/api/admin/specialty_offer.js';
import {onRequestPost as customer} from '../functions/api/client/specialty_offer.js';
const profile={id:crypto.randomUUID(),email:'fixture@example.org',email_verified_at:new Date().toISOString(),is_active:true};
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
  if(u.pathname==='/rest/v1/customer_profiles')return Response.json([profile]);
  if(u.pathname==='/rest/v1/customer_auth_sessions')return Response.json([{expires_at:new Date(Date.now()+60000).toISOString(),
    customer_profile_id:profile.id,customer_profile:profile}]);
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
    const q=u.searchParams;
    if(q.has('structured_terms->>profile_id')||q.has('responded_at')){
      assert.equal(q.get('source'),'eq.specialty_scope_1214');
      const rows=[...saved.values()].filter(r=>
        (!q.has('id')||q.get('id')==='eq.'+r.id)&&
        (!q.has('updated_at')||q.get('updated_at')==='eq.'+r.updated_at)&&
        (!q.has('terms_expires_at')||Date.parse(r.terms_expires_at)>Date.parse(q.get('terms_expires_at').slice(3)))&&
        (!q.has('customer_email')||(q.get('customer_email')==='eq.'+r.customer_email&&q.get('structured_terms->>profile_id')==='eq.'+r.structured_terms?.profile_id))&&
        (q.get('status')==='eq.'+r.status||q.get('status').slice(4,-1).split(',').includes(r.status)));
      if(opts.method==='PATCH')for(const r of rows)Object.assign(r,JSON.parse(opts.body));
      return Response.json(rows);
    }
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
    const offer=(action,version=row.updated_at)=>publish({env,request:new Request(origin+'/api/admin/specialty_offer',{
      method:'POST',headers:{origin,'content-type':'application/json',cookie:'rd_staff_session=test'},
      body:JSON.stringify({lead_id,id,action,version})})});
    const answer=(action,version=row.updated_at)=>customer({env,request:new Request(origin+'/api/client/specialty_offer',{
      method:'POST',headers:{origin,'content-type':'application/json',cookie:'rd_client_session=test'},
      body:JSON.stringify(action==='list'?{action}:{action,id,version})})});
    assert.equal((await offer('publish')).status,revision?409:200);
    if(!revision){
      const response=asset_type==='marine'?'accept':'decline';
      assert.equal((await offer('publish')).status,409);
      const data=await (await answer('list')).json();
      assert.equal(data.offers.find(o=>o.id===id).total,'Proposed total: CAD 425.50');
      assert.doesNotMatch(JSON.stringify(data),/capacity|permissions|approved_by|profile_id|Checked access/i);
      const originalProfile={...profile};
      profile.email_verified_at=null;
      assert.equal((await answer('list')).status,401);
      Object.assign(profile,originalProfile,{id:crypto.randomUUID()});
      assert.deepEqual((await (await answer('list')).json()).offers,[]);
      assert.equal((await answer(response)).status,409);
      Object.assign(profile,originalProfile);
      assert.equal((await answer(response,'2020-01-01T00:00:00Z')).status,409);
      const expiry=row.terms_expires_at;
      row.terms_expires_at='2020-01-01T00:00:00Z';
      assert.equal((await answer(response)).status,409);
      row.terms_expires_at=expiry;
      assert.equal((await answer(response)).status,200);
      assert.equal(row.status,response==='accept'?'scope_accepted':'scope_declined');
      assert.equal((await answer(response)).status,409);
      assert.equal(Date.parse(row.follow_up_at)-Date.parse(row.responded_at),86400000);
      assert.equal((await offer('followed')).status,200);
      assert.equal(row.follow_up_at,null);
      assert.equal(row.structured_terms.followed_by,reviewer);
      assert.equal((await offer('followed')).status,409);
    }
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

// Legacy account summaries match email alone. Specialty quotes belong only on the verified profile route.
import {onRequestGet as history} from '../functions/api/client/account_history_v742.js';
import {loadCustomerRetention} from '../functions/api/client/_lib/customer-retention.js';
let legacyReads=0;
try{
  global.fetch=async url=>{
    const u=new URL(url);
    if(u.pathname.endsWith('/customer_auth_sessions'))return Response.json([{customer_profile:profile,
      customer_profile_id:profile.id,expires_at:new Date(Date.now()+60000).toISOString()}]);
    if(u.pathname.endsWith('/quote_proposal_drafts')){
      assert.equal(u.searchParams.get('and'),'(or(source.is.null,source.neq.specialty_scope_1214))');
      assert.equal(u.searchParams.get('customer_email'),'eq.'+profile.email);
      legacyReads++;
      return Response.json([{id:'standard',title:'Standard car quote'}]);
    }
    return Response.json([]);
  };
  const account=await (await history({env,request:new Request(origin+'/api/client/account_history_v742',{
    headers:{cookie:'rd_client_session=test'}})})).json();
  assert.equal(account.history.quotes[0].id,'standard');
  const retention=await loadCustomerRetention({env,headers:{},profileId:profile.id,email:profile.email});
  assert.equal(retention.quotes.latest.id,'standard');
  assert.equal(legacyReads,2);
  console.log('Specialty account isolation PASS: history and retention keep ordinary quotes');
}finally{global.fetch=original;}

// Staff API entry points must enforce the same specialty boundary as the UI.
import {onRequestPost as saveStandardDraft} from '../functions/api/admin/quote_proposal_drafts_save.js';
import {onRequestPost as saveConversion} from '../functions/api/admin/lead_conversion_draft_save.js';
import {ordinaryLead} from '../functions/api/_lib/standard-lead-guard.js';
import {readFileSync} from 'node:fs';
const standardLead=crypto.randomUUID(),specialtyLead=crypto.randomUUID(),draftId=crypto.randomUUID();
let draft={id:draftId,source:'admin_leads',lead_id:standardLead,status:'draft'};
let writes=0,missing=false;
try{
  global.fetch=async(url,opts={})=>{
    const u=new URL(url),table=u.pathname.split('/').pop();
    if(table==='staff_auth_sessions')return Response.json([{expires_at:new Date(Date.now()+60000).toISOString(),
      staff_user:{id:actor,role_code:'admin',is_active:true}}]);
    if(table==='staff_users')return Response.json([{id:actor,role_code:'admin',is_active:true}]);
    if(opts.method==='POST'||opts.method==='PATCH'){
      writes++;
      return Response.json([{id:draftId,...JSON.parse(opts.body)}]);
    }
    if(table==='public_inquiry_leads'){
      const id=u.searchParams.get('id').slice(3);
      if(missing)return Response.json([]);
      return Response.json([{id,source_path:id===specialtyLead?'/specialty-detailing/':'/book/'}]);
    }
    if(table==='quote_proposal_drafts')return Response.json([draft]);
    throw Error('Unexpected API');
  };
  const call=(fn,data)=>fn({env,request:new Request(origin+'/admin',{
    method:'POST',headers:{origin,'content-type':'application/json',cookie:'rd_staff_session=test'},
    body:JSON.stringify(data)
  })});
  const quote={lead_id:standardLead,title:'Synthetic quote',body:'Synthetic standard vehicle draft'};
  assert.equal((await call(saveStandardDraft,{...quote,lead_id:specialtyLead})).status,409);
  assert.equal((await call(saveStandardDraft,{...quote,source:'specialty_scope_1214'})).status,409);
  draft.lead_id=specialtyLead;
  assert.equal((await call(saveStandardDraft,{...quote,id:draftId})).status,409);
  assert.equal((await call(saveConversion,{lead_id:standardLead,quote_proposal_draft_id:draftId})).status,409);
  draft.lead_id=standardLead;draft.source='specialty_scope_1214';
  assert.equal((await call(saveConversion,{lead_id:standardLead,quote_proposal_draft_id:draftId})).status,409);
  draft.source='admin_leads';
  assert.equal((await call(saveConversion,{lead_id:specialtyLead,quote_proposal_draft_id:draftId})).status,409);
  missing=true;
  assert.equal((await call(saveStandardDraft,quote)).status,409);
  assert.equal(writes,0);
  missing=false;
  assert.equal(await ordinaryLead(env,specialtyLead),false);
  assert.equal(await ordinaryLead(env,standardLead),true);
  assert.equal(await ordinaryLead(env,null),true);
  assert.equal((await call(saveStandardDraft,quote)).status,200);
  assert.equal((await call(saveConversion,{lead_id:standardLead,quote_proposal_draft_id:draftId})).status,200);
  assert.equal(writes,3); // standard draft, standard conversion, standard lead status
  // Runtime delivery/booking modules are bundled by Cloudflare; verify the
  // compiled source invokes the shared proven guard before side effects.
  for(const [file,gate,sideEffect] of [
    ['quote_proposal_deliver.js','await ordinaryLead(env,draft.lead_id)','await dispatchNotificationThroughProvider(env, event'],
    ['lead_conversion_create_booking.js','await ordinaryLead(env,conversion.lead_id)','const bookingPayload =']
  ]){
    const s=readFileSync(new URL('../functions/api/admin/'+file,import.meta.url),'utf8');
    assert(s.includes(gate)&&s.includes(sideEffect)&&s.indexOf(gate)<s.indexOf(sideEffect));
    assert(s.includes('QUOTE_LEAD_MISMATCH'));
  }
  console.log('Specialty standard quote boundary PASS: direct API, prior lead, cross-lead link and ordinary path');
}finally{global.fetch=original;}
