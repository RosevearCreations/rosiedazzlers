import {latestRecoveredScope1126} from './task-scope-recovery-v1126.js';
import {serviceHeaders} from './staff-auth.js';
import {QC_EVENT749,reconcileQuality749} from './quality-v749.js';
import {TASK_PREFIX1126,taskQualityEvidence1126,requiresTaskEnrollment1126,missingTaskEvidence1126} from '../../../assets/detailer-service-tasks-v1126.mjs';

export async function qualitySnapshot749(env,bookingId){
  const types=Object.values(QC_EVENT749).join(',');
  const evQuery=new URLSearchParams({select:'id,booking_id,event_type,created_at,actor_name,payload',booking_id:`eq.${bookingId}`,event_type:`in.(${types})`,order:'created_at.asc,id.asc',limit:'250'});
  const mediaQuery=new URLSearchParams({select:'id,stage,visibility,review_status,thread_status,media_url,storage_bucket,storage_path,created_at',booking_id:`eq.${bookingId}`,stage:'in.(arrival,final,issue,during)',order:'created_at.desc',limit:'150'});
  const [er,mr]=await Promise.all([
    fetch(`${env.SUPABASE_URL}/rest/v1/booking_events?${evQuery}`,{headers:serviceHeaders(env)}),
    fetch(`${env.SUPABASE_URL}/rest/v1/job_media?${mediaQuery}`,{headers:serviceHeaders(env)})
  ]);
  if(!er.ok||!mr.ok)throw Error('Quality receipts or private photo evidence could not be verified; completion is held.');
  const events=await er.json(),media=await mr.json();
  if(!Array.isArray(events)||!Array.isArray(media)||events.length>=250||media.length>=150)throw Error('Quality source is incomplete; Operations must inspect the full history.');
  const taskEvidence=await loadTaskQualityEvidence1126(env,bookingId);
  return {events,media,summary:reconcileQuality749(events,media,taskEvidence)};
}

export async function saveQualityReceipt749(env,row){
  const res=await fetch(`${env.SUPABASE_URL}/rest/v1/booking_events`,{method:'POST',headers:{...serviceHeaders(env),Prefer:'return=representation'},body:JSON.stringify([row])}).catch(()=>null);
  if(res?.status===409){
    const q=new URLSearchParams({select:'id,event_type,booking_id,payload',id:`eq.${row.id}`,limit:'1'});
    const read=await fetch(`${env.SUPABASE_URL}/rest/v1/booking_events?${q}`,{headers:serviceHeaders(env)});
    const existing=read.ok?(await read.json().catch(()=>[]))[0]:null;
    if(existing?.id===row.id&&existing?.booking_id===row.booking_id&&existing?.event_type===row.event_type&&
      Object.keys(row.payload||{}).every(key=>JSON.stringify(existing.payload?.[key])===JSON.stringify(row.payload?.[key])))return {duplicate:true};
    throw Error('A different quality receipt already uses this operation ID. Reload before continuing.');
  }
  if(!res?.ok)throw Error('Quality receipt outcome is uncertain. Reload the source before retrying with the SAME operation ID.');
  const inserted=await res.json().catch(()=>[]);
  if(!inserted?.[0]?.id)throw Error('Quality receipt confirmation unavailable. Reload before retrying.');
  return {duplicate:false};
}

export async function loadTaskQualityEvidence1126(env,bookingId){
  const q=new URLSearchParams({select:'id,staff_user_id,note,visibility,source_channel,review_status,thread_status',booking_id:'eq.'+bookingId,note:'like.'+TASK_PREFIX1126.trim()+'*',order:'created_at.desc,id.desc',limit:'1'});
  const response=await fetch(`${env.SUPABASE_URL}/rest/v1/job_updates?${q}`,{headers:serviceHeaders(env)});
  if(!response.ok)throw Error('Private checklist source could not be verified.');
  const rows=await response.json();
  if(!Array.isArray(rows))throw Error('Private checklist source response invalid.');
  const bookingResponse=await fetch(`${env.SUPABASE_URL}/rest/v1/bookings?select=id,package_code,addons,current_workflow_stage,job_status,status&id=eq.${encodeURIComponent(bookingId)}&limit=1`,{headers:serviceHeaders(env)});
  if(!bookingResponse.ok)throw Error('Booked service selection could not be verified.');
  const booking=(await bookingResponse.json())?.[0];
  if(!booking||booking.id!==bookingId)throw Error('Booked service selection absent.');
  if(!rows.length&&!requiresTaskEnrollment1126(booking))return null;
  const recovery=await latestRecoveredScope1126(env,booking);
  if(!rows.length)return missingTaskEvidence1126(booking,recovery?.id||null);
  return taskQualityEvidence1126(rows[0],booking,recovery?.id||null);
}

export async function requireTaskCompletion1126(env,bookingId){
  const enrolled=await loadTaskQualityEvidence1126(env,bookingId);
  if(!enrolled)return {enrolled:false,allowed:true};
  if(!enrolled.ready)return {enrolled:true,allowed:false};
  const summary=(await qualitySnapshot749(env,bookingId)).summary;
  return {enrolled:true,allowed:!!summary.service_tasks&&summary.approved===true&&summary.service_tasks.revision===enrolled.revision};
}
