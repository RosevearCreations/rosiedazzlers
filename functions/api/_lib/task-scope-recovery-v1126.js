// Private immutable source-attestation receipt; no price, booking, or consent mutation.
import {serviceHeaders} from './staff-auth.js';
import {TASK_SCOPE_EVENT1126,recoveredPlan1126,selectionRevision1126} from '../../../assets/detailer-service-tasks-v1126.mjs';
export async function latestRecoveredScope1126(env,booking){
  const q=new URLSearchParams({select:'id,payload',booking_id:'eq.'+booking.id,event_type:'eq.'+TASK_SCOPE_EVENT1126,order:'created_at.desc,id.desc',limit:'1'});
  const res=await fetch(`${env.SUPABASE_URL}/rest/v1/booking_events?${q}`,{headers:serviceHeaders(env)});
  if(!res.ok)throw Error('Private original-scope receipt source unavailable.');
  const rows=await res.json();
  if(!Array.isArray(rows))throw Error('Private original-scope receipt response invalid.');
  if(!rows.length)return null;
  const row=rows[0],selection=await selectionRevision1126(booking);
  // A changed booked selection invalidates the old attested recovery, allowing
  // fresh canonical scope or a new source attestation on the current selection.
  if(row.payload?.selection_revision!==selection)return null;
  const plan=recoveredPlan1126(row.payload,booking,selection,row.id);
  if(!plan)throw Error('Current scope-recovery receipt is invalid. Operations must reconcile it.');
  return {id:row.id,plan};
}
