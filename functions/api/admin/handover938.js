import {requireStaffAccess,isUuid,serviceHeaders} from '../_lib/staff-auth.js';
import {reply,originals,validateReport,latest,reportType,choiceType,save942,writeFailure942,publicChoices942} from '../_lib/handover938.js';
export async function onRequestPost({request,env}){
 try{
  const body=await request.json(),booking=body.booking_id;
  if(!isUuid(booking))return reply({error:'Select a booking.'},400);
  const access=await requireStaffAccess({request,env,body,bookingId:booking,capability:'work_booking',allowLegacyAdminFallback:false});
  if(!access.ok)return access.response;
  if(access.auth_mode!=='session')return reply({error:'Sign in to manage the private handover.'},401);
  if(request.headers.get('origin')!==new URL(request.url).origin)return reply({error:'Use the staff workspace.'},403);
  if(['maintenance_read','maintenance_ack'].includes(body.action)){
   if(body.action==='maintenance_ack'&&!isUuid(body.expectedChoice))return reply({error:'Reload the current maintenance request.'},400);
   const res=await fetch(env.SUPABASE_URL+'/rest/v1/rpc/rosie943_maintenance_followup',{method:'POST',headers:serviceHeaders(env),body:JSON.stringify({p_booking:booking,p_action:body.action==='maintenance_read'?'read':'ack',p_expected_choice:body.expectedChoice??null,p_actor:access.actor?.full_name||'Staff'})});
   if(!res.ok)throw Error('Maintenance request unavailable');
   const result=await res.json();
   if(result.state==='stale_choice'||(body.action==='maintenance_ack'&&['unavailable','not_requested'].includes(result.state)))return reply({error:'The customer request changed. Reload before reviewing.'},409);
   if(!['requested','reviewed','not_requested','unavailable'].includes(result.state))throw Error('Invalid maintenance state');
   return reply(result);
  }
  const media=body.action==='withdraw'?[]:await originals(env,booking);
  if(body.action==='read'){
   const report=await latest(env,booking,reportType),choices=await latest(env,booking,choiceType);
   return reply({reportRevision:report?.id??null,media:media.map(({id,stage,caption,created_at,captured_at,time_source,viewpoint})=>({id,stage,caption,created_at,captured_at,time_source,viewpoint})),views:report?.payload.views,choices:report&&!report.payload.withdrawn&&choices?.payload.report===report.id?publicChoices942(choices,report):null});
  }
  const views=body.action==='save'?validateReport(body.views,media):null;
  if(body.action!=='withdraw'&&!views)return reply({error:'For each view choose distinct verified originals and enter a note and care advice, or skip with a reason.'},400);
  const result=await save942(env,{booking,type:reportType,expectedReport:body.expectedReport,requestId:body.requestId,payload:body.action==='withdraw'?{withdrawn:true}:{views},actor:access.actor?.full_name||'Staff'});
  const failure=writeFailure942(result);if(failure)return failure;
  const current=await latest(env,booking,reportType);
  if(current?.id!==result.id)return reply({error:'A newer report exists. Reload before editing.',code:'stale_report'},409);
  return reply({ok:true,reportRevision:result.id,replayed:result.state==='replayed'});
 }catch{return reply({error:'Private handover unavailable. Retry the exact same request or reload.'},503);}
}
