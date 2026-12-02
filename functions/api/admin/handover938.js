import {requireStaffAccess,isUuid} from '../_lib/staff-auth.js';
import {reply,originals,validateReport,latest,reportType,choiceType,save942,writeFailure942,publicChoices942} from '../_lib/handover938.js';
export async function onRequestPost({request,env}){
 try{
  const body=await request.json(),booking=body.booking_id;
  if(!isUuid(booking))return reply({error:'Select a booking.'},400);
  const access=await requireStaffAccess({request,env,body,bookingId:booking,capability:'work_booking',allowLegacyAdminFallback:false});
  if(!access.ok)return access.response;
  if(access.auth_mode!=='session')return reply({error:'Sign in to manage the private handover.'},401);
  if(request.headers.get('origin')!==new URL(request.url).origin)return reply({error:'Use the staff workspace.'},403);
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
