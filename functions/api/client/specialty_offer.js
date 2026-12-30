import {getCurrentCustomerSession} from '../_lib/customer-session.js';
import {serviceHeaders,isUuid,json} from '../_lib/staff-auth.js';
const fail=(status=409)=>json({ok:false,error:'Sign in with a verified account or reload current offers.'},status);
export async function onRequestPost({request,env}){
  if(request.headers.get('origin')!==new URL(request.url).origin)return fail(403);
  try{
    const {customer_profile:p}=await getCurrentCustomerSession({env,request});
    if(!p?.email_verified_at||!isUuid(p.id)||!p.email)return fail(401);
    const x=await request.json(),list=x.action==='list';
    if(!list&&(typeof x.id!=='string'||!isUuid(x.id)||!['accept','decline'].includes(x.action)||typeof x.version!=='string'||!Number.isFinite(Date.parse(x.version))))return fail(400);
    const base=env.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/quote_proposal_drafts?source=eq.specialty_scope_1214&booking_id=is.null&final_booking_id=is.null&customer_email=eq.'+encodeURIComponent(p.email)+
      '&structured_terms->>profile_id=eq.'+p.id+'&structured_terms->>kind=eq.specialty_1214';
    const now=new Date(),stamp=now.toISOString(),accept=x.action==='accept';
    const path=list?'&status=in.(scope_offered,scope_accepted,scope_declined)&order=updated_at.desc&limit=50':
      '&id=eq.'+x.id+'&status=eq.scope_offered&responded_at=is.null&terms_expires_at=gt.'+encodeURIComponent(stamp)+'&updated_at=eq.'+encodeURIComponent(x.version);
    if(!list){
      const options={cache:'no-store',redirect:'error',headers:serviceHeaders(env)};
      const current=await fetch(base+path+'&select=lead_id',options);
      if(!current.ok)return fail();
      const drafts=await current.json();
      if(drafts.length!==1||!isUuid(drafts[0].lead_id))return fail();
      const lead=await fetch(env.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/public_inquiry_leads?select=id,email&id=eq.'+
        drafts[0].lead_id+'&source_path=eq.%2Fspecialty-detailing%2F&status=in.(new,reviewing,contacted)&converted_booking_id=is.null',options);
      if(!lead.ok)return fail();
      const leads=await lead.json();
      if(leads.length!==1||leads[0].id!==drafts[0].lead_id||leads[0].email.trim().toLowerCase()!==p.email)return fail();
    }
    const r=await fetch(base+path+'&select=id,status,structured_terms,updated_at,terms_expires_at,responded_at',{
      cache:'no-store',redirect:'error',headers:{...serviceHeaders(env),Prefer:'return=representation'},
      method:list?'GET':'PATCH',body:list?undefined:JSON.stringify({status:accept?'scope_accepted':'scope_declined',
        [accept?'accepted_at':'declined_at']:stamp,responded_at:stamp,updated_at:stamp,follow_up_at:new Date(+now+86400000).toISOString()})});
    if(!r.ok)return fail();
    const rows=await r.json();
    if(!list&&(rows.length!==1||rows[0].id!==x.id||rows[0].status!==(accept?'scope_accepted':'scope_declined')))return fail();
    const offers=rows.map(row=>{
      const {kind,profile_id,asset,scope,total,duration}=row.structured_terms;
      if(kind!=='specialty_1214'||profile_id!==p.id)throw Error();
      const status=row.status==='scope_offered'&&!(Date.parse(row.terms_expires_at)>Date.now())?'expired':row.status;
      return {id:row.id,status,version:row.updated_at,asset,scope,total,duration,expires:row.terms_expires_at};
    });
    return json({ok:true,offers});
  }catch{return fail();}
}
