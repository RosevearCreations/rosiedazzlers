import {requireStaffAccess,json} from '../_lib/staff-auth.js';
import {loadTaskScope1126} from '../_lib/service-tasks-v1126.js';
export async function onRequestPost({request,env}){
  try{
    const body=await request.json().catch(()=>({})),bookingId=String(body.booking_id||'').trim();
    const access=await requireStaffAccess({request,env,body,capability:'work_booking',bookingId,allowLegacyAdminFallback:false});
    if(!access.ok)return access.response;
    if(access.auth_mode!=='session'||request.headers.get('origin')!==new URL(request.url).origin)return json({ok:false,error:'Current same-origin staff session required.'},403);
    const scope=await loadTaskScope1126({env,actor:access.actor,bookingId});
    return json(scope,scope.ok?200:scope.status);
  }catch{return json({ok:false,error:'Task scope unavailable; no work was authorized.'},503);}
}
