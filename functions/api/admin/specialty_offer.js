import {requireStaffAccess,serviceHeaders,isUuid,json} from '../_lib/staff-auth.js';
const fail=(error,status=409)=>json({ok:false,error},status);
export async function onRequestPost({request,env}){
  if(request.headers.get('origin')!==new URL(request.url).origin)return fail('Same origin required.',403);
  const auth=await requireStaffAccess({env,request,capability:'manage_bookings',allowLegacyAdminFallback:false});
  if(!auth.ok||auth.auth_mode!=='session'||!auth.actor?.is_admin||!isUuid(auth.actor.id))return fail('Administrator required.',403);
  const x=await request.json().catch(()=>null);
  if(!isUuid(x?.id)||!isUuid(x?.lead_id)||typeof x.version!=='string'||!Number.isFinite(Date.parse(x.version))||
    !['publish','followed'].includes(x.action)||Object.keys(x).some(k=>!['id','lead_id','version','action'].includes(k)))return fail('Invalid action.',400);
  const headers=serviceHeaders(env),base=env.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/';
  async function one(path,init={}){
    const r=await fetch(base+path,{cache:'no-store',redirect:'error',headers:{...headers,Prefer:'return=representation'},...init});
    if(!r.ok)throw Error();
    const rows=await r.json();
    if(!Array.isArray(rows)||rows.length!==1)throw Error();
    return rows[0];
  }
  try{
    const now=new Date().toISOString(),publish=x.action==='publish';
    const filter='quote_proposal_drafts?id=eq.'+x.id+'&lead_id=eq.'+x.lead_id+'&source=eq.specialty_scope_1214&booking_id=is.null&final_booking_id=is.null&updated_at=eq.'+encodeURIComponent(x.version)+
      (publish?'&status=eq.scope_approved&responded_at=is.null&terms_expires_at=gt.'+encodeURIComponent(now):'&status=in.(scope_accepted,scope_declined)&responded_at=not.is.null');
    const patch={updated_at:now,updated_by_staff_user_id:auth.actor.id};
    if(publish){
      const row=await one(filter+'&select=body,updated_at,created_by_staff_user_id,updated_by_staff_user_id,terms_expires_at');
      if(!isUuid(row.created_by_staff_user_id)||row.updated_by_staff_user_id!==auth.actor.id||row.created_by_staff_user_id===auth.actor.id)return fail('Only the independent approving administrator can publish.',403);
      const lead=await one('public_inquiry_leads?id=eq.'+x.lead_id+'&source_path=eq.%2Fspecialty-detailing%2F&status=in.(new,reviewing,contacted)&converted_booking_id=is.null&select=email,message');
      const email=String(lead.email||'').trim().toLowerCase();
      if(!/^[a-z0-9._+%-]+@[a-z0-9.-]+$/.test(email))return fail('A verified contact email is required.');
      const profile=await one('customer_profiles?select=id,email&is_active=eq.true&email_verified_at=not.is.null&email=eq.'+encodeURIComponent(email));
      if(!isUuid(profile.id)||profile.email!==email)throw Error();
      const [,asset,scope,total,duration]=row.body.split('\n');
      const lines=lead.message.split('\n');
      if(!['Marine','Private aircraft','Commercial semi-truck'].includes(asset)||
        lines[1]!=='Asset: '+asset+(asset==='Marine'?' — out of water':'')||
        (asset==='Marine'&&!lines.includes('Customer confirms out of water; staff verifies safe access.'))||
        (asset==='Private aircraft'&&!lines.some(l=>l.startsWith('Staff must verify training, insurance, operator/airport permission')))||
        !scope.startsWith('Scope: ')||!/^Proposed total: CAD \d+\.\d{2}$/.test(total)||!/^Duration: \d+ minutes$/.test(duration))throw Error();
      Object.assign(patch,{status:'scope_offered',customer_email:email,structured_terms_created_at:now,
        structured_terms:{kind:'specialty_1214',profile_id:profile.id,approved_by:auth.actor.id,approved_at:row.updated_at,asset,scope,total,duration,expires:row.terms_expires_at}});
    }else{
      const row=await one(filter+'&select=structured_terms');
      if(row.structured_terms?.kind!=='specialty_1214'||row.structured_terms.followed_at)throw Error();
      patch.structured_terms={...row.structured_terms,followed_at:now,followed_by:auth.actor.id};
      patch.follow_up_at=null;
    }
    const saved=await one(filter+'&select=id,updated_by_staff_user_id,structured_terms',{method:'PATCH',body:JSON.stringify(patch)});
    if(saved.id!==x.id||saved.updated_by_staff_user_id!==auth.actor.id||saved.structured_terms?.kind!=='specialty_1214')throw Error();
    return json({ok:true,id:x.id});
  }catch{return fail('Reload drafts and check the current scope, expiry and verified account.');}
}
