import {serviceHeaders,isUuid} from './staff-auth.js';
import {canWorkMobileBooking745} from './detailer-mobile-scope-v745.js';
import {latestRecoveredScope1126} from './task-scope-recovery-v1126.js';
import {loadPricingCatalog} from './pricing-catalog.js';
import {buildTasks1126,taskRevision1126,selectionRevision1126} from '../../../assets/detailer-service-tasks-v1126.mjs';
export async function loadTaskScope1126({env,actor,bookingId}){
  if(!isUuid(bookingId))return {ok:false,status:400,error:'A valid booking is required.'};
  const res=await fetch(`${env.SUPABASE_URL}/rest/v1/bookings?select=id,updated_at,package_code,addons,assigned_staff_user_id,assigned_staff_email,current_workflow_stage,job_status,status&id=eq.${encodeURIComponent(bookingId)}&limit=1`,{headers:serviceHeaders(env)});
  if(!res.ok)return {ok:false,status:503,error:'Original booking scope is unavailable.'};
  const row=(await res.json().catch(()=>[]))?.[0];
  if(!row)return {ok:false,status:404,error:'Booking unavailable.'};
  if(!await canWorkMobileBooking745({env,actor,booking:row}))return {ok:false,status:403,error:'Assignment is no longer authorized.'};
  const stage=String(row.current_workflow_stage||row.job_status||'').toLowerCase();
  if(!['arrived','detailing','paused'].includes(stage))return {ok:false,status:409,error:'Open an active assigned job.'};
  const recovery=await latestRecoveredScope1126(env,row);
  const plan=recovery?.plan||buildTasks1126(row,await loadPricingCatalog(env));
  return {ok:true,plan,revision:await taskRevision1126(plan),booking_revision:row.updated_at,selection_revision:await selectionRevision1126(row),stage};
}
