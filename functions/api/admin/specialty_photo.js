import {requireStaffAccess,serviceHeaders,json,isUuid} from '../_lib/staff-auth.js';
import {privateBucket,bucket} from '../_lib/specialty-photo.js';

export async function onRequestGet({request,env}){
  const deny=()=>json({ok:false,error:'Private preview unavailable.'},404);
  try{
    if(request.headers.has('x-staff-user-id')||request.headers.has('x-staff-email'))return deny();
    const access=await requireStaffAccess({request,env,capability:'manage_bookings'});
    if(!access.ok||access.auth_mode!=='session')return json({ok:false},403);
    const id=new URL(request.url).searchParams.get('id');
    if(!isUuid(id)||!await privateBucket(env))return deny();
    const base=env.SUPABASE_URL.replace(/\/+$/,'');
    const opts={headers:serviceHeaders(env),cache:'no-store',redirect:'error'};
    async function one(path){
      const res=await fetch(base+'/rest/v1/'+path,opts);
      if(!res.ok)return null;
      const rows=await res.json();
      return rows?.length===1?rows[0]:null;
    }
    const row=await one('photo_estimate_uploads?id=eq.'+encodeURIComponent(id)+'&select=lead_id,intake_id,bucket,object_path,content_type,verified_at,linked_at,privacy_status,status,file_size_bytes');
    if(!row?.verified_at||!row.linked_at||!isUuid(row.lead_id)||!isUuid(row.intake_id)||
      !['uploaded','linked','reviewed'].includes(row.status)||row.bucket!==bucket||
      !['pending_review','approved_private','needs_blur'].includes(row.privacy_status)||
      row.content_type!=='image/jpeg'||!/^photo-estimates\/[A-Za-z0-9_-]+\.jpg$/.test(row.object_path)||
      !row.object_path.endsWith('_'+row.intake_id+'_specialty-'+row.lead_id+'.jpg'))return deny();
    const lead=await one('public_inquiry_leads?id=eq.'+row.lead_id+'&select=source_path,message');
    if(lead?.source_path!=='/specialty-detailing/'||
      !lead.message.split('\n').includes('Private review consent only. Confirm linked upload before use: '+row.intake_id))return deny();
    const res=await fetch(base+'/storage/v1/object/authenticated/'+bucket+'/'+row.object_path,opts);
    const size=Number(res.headers.get('content-length'));
    if(!res.ok||res.headers.get('content-type')!=='image/jpeg'||size<1||size>4194304||size!==row.file_size_bytes)return deny();
    return new Response(res.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private,no-store',
      'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"}});
  }catch{return deny();}
}
