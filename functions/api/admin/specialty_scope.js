import {requireStaffAccess,serviceHeaders,isUuid,json} from '../_lib/staff-auth.js';
import {hasActionAccess} from '../_lib/action-permissions.js';

const categories=new Map([
  ['Asset: Marine — out of water','Marine'],
  ['Asset: Commercial semi-truck','Commercial semi-truck'],
  ['Asset: Private aircraft','Private aircraft']
]);
const fail=(error,status=400)=>json({ok:false,error},status);
const valid=(s,min,max)=>typeof s==='string'&&s.trim().length>=min&&s.length<=max&&!/[\u0000-\u001f<>]/.test(s);
export async function onRequestPost({request,env}){
  if(request.headers.get('origin')!==new URL(request.url).origin)return fail('Same-origin request required.',403);
  if(!/^application\/json\b/i.test(request.headers.get('content-type')||'')||Number(request.headers.get('content-length'))>5000)return fail('Invalid review request.');
  const access=await requireStaffAccess({env,request,capability:'manage_bookings'});
  if(!access.ok||access.auth_mode!=='session'||!isUuid(access.actor.id)||!hasActionAccess(access.actor,'operations.quote.manage'))
    return fail('Staff quote permission required.',403);
  try{
    const raw=await request.text();
    if(raw.length>5000)return fail('Review too long.');
    const x=JSON.parse(raw);
    const deciding=x&&Object.hasOwn(x,'decision');
    if(deciding){
      if(!access.actor.is_admin)return fail('An independent administrator is required.',403);
      if(!isUuid(x.lead_id)||!isUuid(x.id)||!['approve','revise'].includes(x.decision)||
        !valid(x.note,8,300)||!valid(x.version,10,50)||!Number.isFinite(Date.parse(x.version))||
        Object.keys(x).some(k=>!['id','lead_id','decision','note','version'].includes(k)))return fail('Check decision, review note and draft version.');
    }
    const allowed=['lead_id','id','scope','safety','capacity','minutes','total_cents','verified'];
    if(!deciding&&(!x||!isUuid(x.lead_id)||!isUuid(x.id)||Object.keys(x).some(k=>!allowed.includes(k))||
      !valid(x.scope,12,800)||!valid(x.safety,12,500)||!valid(x.capacity,8,300)||x.verified!==true||
      !Number.isSafeInteger(x.minutes)||x.minutes<1||x.minutes>10080||
      !Number.isSafeInteger(x.total_cents)||x.total_cents<1||x.total_cents>2147483647))
      return fail('Check scope, safety verification, capacity, minutes and CAD total.');
    const base=env.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/';
    const headers=serviceHeaders(env);
    const read=async path=>{
      const res=await fetch(base+path,{headers,cache:'no-store',redirect:'error'});
      if(!res.ok)throw Error();
      const rows=await res.json();
      return rows?.length===1?rows[0]:null;
    };
    const lead=await read('public_inquiry_leads?select=id,source_path,status,message,converted_booking_id&id=eq.'+x.lead_id);
    const lines=String(lead?.message||'').split('\n');
    const asset=categories.get(lines[1]);
    if(!asset||lead.id!==x.lead_id||lead.source_path!=='/specialty-detailing/'||lead.converted_booking_id||
      !['new','reviewing','contacted'].includes(lead.status)||
      (asset==='Marine'&&!lines.includes('Customer confirms out of water; staff verifies safe access.'))||
      (asset==='Private aircraft'&&!lines.some(line=>line.startsWith('Staff must verify training, insurance, operator/airport permission'))))
      return fail('An open specialty inquiry with the required acknowledgments is needed.',409);
    if(deciding){
      const fields='id,lead_id,source,status,created_by_staff_user_id,updated_by_staff_user_id,updated_at,terms_expires_at,internal_note,body';
      const filter='quote_proposal_drafts?select='+fields+'&id=eq.'+x.id+'&lead_id=eq.'+x.lead_id+
        '&source=eq.specialty_scope_1214&status=eq.needs_review&updated_at=eq.'+encodeURIComponent(x.version)+
        '&booking_id=is.null&sent_at=is.null&terms_expires_at=is.null&accepted_at=is.null&declined_at=is.null';
      const row=await read(filter);
      if(!row||!isUuid(row.created_by_staff_user_id)||row.created_by_staff_user_id.toLowerCase()===access.actor.id.toLowerCase()||
        row.body?.split('\n')[1]!==asset)return fail('Use another administrator and a current, matching scope.',409);
      const now=new Date();
      const patch={status:x.decision==='approve'?'scope_approved':'scope_revision',
        updated_by_staff_user_id:access.actor.id,updated_at:now.toISOString(),
        internal_note:x.note.trim(),terms_expires_at:x.decision==='approve'?new Date(now.getTime()+7*86400000).toISOString():null};
      const response=await fetch(base+filter+'&created_by_staff_user_id=eq.'+row.created_by_staff_user_id,{
        method:'PATCH',redirect:'error',headers:{...headers,Prefer:'return=representation'},body:JSON.stringify(patch)});
      if(!response.ok)throw Error();
      const saved=await response.json();
      if(saved.length!==1||saved[0].id!==x.id||saved[0].status!==patch.status||
        saved[0].updated_by_staff_user_id!==access.actor.id||saved[0].internal_note!==patch.internal_note||
        (patch.terms_expires_at&&Date.parse(saved[0].terms_expires_at)!==Date.parse(patch.terms_expires_at)))
        return fail('Decision not confirmed. Reload saved drafts.',409);
      return json({ok:true,id:x.id,status:patch.status,delivered:false,booking_created:false,payment_taken:false});
    }
    const draft={id:x.id,lead_id:x.lead_id,source:'specialty_scope_1214',status:'needs_review',
      created_by_staff_user_id:access.actor.id,updated_by_staff_user_id:access.actor.id,
      title:asset+' custom scope — internal review',
      body:['Internal review only. No offer, booking, deposit or payment.',asset,
        'Scope: '+x.scope.trim(),'Proposed total: CAD '+(x.total_cents/100).toFixed(2),
        'Duration: '+x.minutes+' minutes','Capacity plan: '+x.capacity.trim(),
        'Staff safety and permission checks: '+x.safety.trim()].join('\n')};
    const fields='id,lead_id,source,status,created_by_staff_user_id,body';
    const res=await fetch(base+'quote_proposal_drafts?select='+fields,{method:'POST',redirect:'error',
      headers:{...headers,Prefer:'return=representation'},body:JSON.stringify(draft)});
    if(!res.ok&&res.status!==409)throw Error();
    const saved=res.status===409?await read('quote_proposal_drafts?select='+fields+'&id=eq.'+x.id):(await res.json())[0];
    if(!saved||!fields.split(',').every(k=>saved[k]===draft[k]))return fail('Review differs from the saved version. Reload drafts.',409);
    return json({ok:true,id:saved.id,status:saved.status,delivered:false,booking_created:false,payment_taken:false});
  }catch{return fail('Review not confirmed. Retry unchanged or load saved drafts.',503);}
}
