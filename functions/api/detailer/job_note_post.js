import {onsiteQuote} from '../_lib/onsite-quote-v1127.js';
import { requireStaffAccess, serviceHeaders, json } from "../_lib/staff-auth.js";
import { requireActionAccess } from "../_lib/action-permissions.js";
import { normalizeAudience, normalizeLiveStage, audienceFields, schemaLooksLegacy } from "../_lib/job-live-feed.js";
import { queueCustomerLiveAlert, queueStaffLiveAlert, requireLiveCommunicationOpen } from "../_lib/live-interaction-alerts.js";
import {loadTaskScope1126} from "../_lib/service-tasks-v1126.js";
import {isTaskNote1126,parseTaskRecord1126,encodeTaskReceipt1126} from "../../../assets/detailer-service-tasks-v1126.mjs";

export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    const body = await request.json().catch(() => ({}));
    const bookingId = String(body.booking_id || '').trim();
    let note = String(body.note || '').trim();
    const audience = normalizeAudience(body.audience, body.visibility);
    const stage = normalizeLiveStage(body.stage);
    const customerActionRequired = body.customer_action_required === true;
    const recommendationTitle = String(body.recommendation_title || '').trim().slice(0, 180);
    const recommendationAmountCents = body.recommendation_amount_cents != null ? Math.max(0, Math.round(Number(body.recommendation_amount_cents) || 0)) : normalizeCents(body.recommendation_amount ?? 0);

    if (!bookingId) return json({ error: 'Missing booking_id.' }, 400);
    if (!note) return json({ error: 'Missing note.' }, 400);
    if (stage === 'recommendation' && recommendationAmountCents > 0 && !customerActionRequired) return json({ error:'Price recommendations must request a customer decision.' }, 400);
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Server configuration is incomplete.' }, 500);

    const access = await requireStaffAccess({ request, env, body, capability: 'work_booking', bookingId, allowLegacyAdminFallback: false });
    if (!access.ok) return access.response;
    const actionAccess = requireActionAccess(access.actor, 'detailer.message.send');
    if (!actionAccess.ok) return actionAccess.response;
    const taskRecord1126=isTaskNote1126(note);
    if(taskRecord1126){
      if(access.auth_mode!=='session'||request.headers.get('origin')!==new URL(request.url).origin||audience!=='internal'||stage!=='during'||customerActionRequired||recommendationAmountCents>0)return json({error:'Task progress requires a current same-origin private staff record.'},403);
      const scope=await loadTaskScope1126({env,actor:access.actor,bookingId});
      if(!scope.ok)return json({error:scope.error},scope.status);
      if(!['detailing','paused'].includes(scope.stage)||scope.booking_revision!==String(body.expected_updated_at||'')||!(note=encodeTaskReceipt1126(scope,parseTaskRecord1126(note))))return json({error:'Booked scope or job revision changed, or a task exception requires review. Reload before saving.'},409);
    }
    const communication = await requireLiveCommunicationOpen(env, bookingId);
    if (!communication.ok) return json({ error:'Live job messaging is closed because this job is no longer active.', communication_state:communication.state.state },409);
    if(stage==='recommendation' && customerActionRequired){
      const price=body.recommendation_amount_cents;
      if(!Number.isSafeInteger(price)||price<0||!recommendationTitle||note.length>3600)
        return json({error:'Enter the scope, title and a valid CAD price in cents.'},400);
      const header=onsiteQuote(communication.booking,body.extra_minutes,body.spare_minutes);
      if(!header||body.spare_minutes===body.extra_minutes)
        return json({error:'Allow time for approval and the extra within today’s active booking. Otherwise reschedule.'},409);
      note=header+'\n'+note;
    }
    const actor = access.actor || {};
    const audiencePatch = audienceFields(audience, actor);
    const base = {
      booking_id: bookingId,
      created_by: actor.full_name || actor.email || 'Staff',
      note: note.slice(0, 4000),
      visibility: audiencePatch.visibility,
      staff_user_id: actor.id || null
    };
    const enhanced = {
      ...base,
      stage,
      source_channel: 'detailer',
      customer_action_required: customerActionRequired,
      recommendation_title: stage === 'recommendation' ? (recommendationTitle || note.slice(0, 120)) : null,
      recommendation_amount_cents: stage === 'recommendation' && recommendationAmountCents > 0 ? recommendationAmountCents : null,
      recommendation_status: stage === 'recommendation' ? (customerActionRequired ? 'awaiting_customer' : 'informational') : null,
      ...audiencePatch
    };

    let usedLegacySchema = false;
    let insertRes = await insertUpdate(env, enhanced);
    if (!insertRes.ok) {
      const text = await insertRes.text();
      if (taskRecord1126||stage==='recommendation'||!schemaLooksLegacy(text)) return json({ error: `Could not save note. ${text}` }, 500);
      usedLegacySchema = true;
      insertRes = await insertUpdate(env, base);
      if (!insertRes.ok) return json({ error: `Could not save note. ${await insertRes.text()}` }, 500);
    }
    const row = (await insertRes.json().catch(() => []))?.[0] || null;

    await fetch(`${env.SUPABASE_URL}/rest/v1/booking_events`, {
      method: 'POST',
      headers: serviceHeaders(env),
      body: JSON.stringify([{
        booking_id: bookingId,
        event_type: audience === 'customer' ? 'detailer_update_posted' : audience === 'review' ? 'progress_update_pending_review' : 'internal_note_posted',
        event_note: audience === 'customer' ? note.slice(0, 250) : `${stage} ${audience} note saved.`,
        actor_name: actor.full_name || actor.email || 'Staff',
        payload: { audience, stage, customer_action_required: customerActionRequired, actor_id: actor.id || null, update_id: row?.id || null, recommendation_amount_cents:recommendationAmountCents || null }
      }])
    }).catch(() => null);
    await fetch(`${env.SUPABASE_URL}/rest/v1/bookings?id=eq.${encodeURIComponent(bookingId)}`, {
      method:'PATCH', headers:{...serviceHeaders(env), Prefer:'return=minimal'}, body:JSON.stringify({ progress_last_staff_update_at:new Date().toISOString() })
    }).catch(()=>null);

    let notification = null;
    if (taskRecord1126) {
      // Checklist progress is a private job record, not a communication event.
      notification = { ok:false, skipped:true, reason:'private_service_task_progress' };
    } else if (audience === 'customer') {
      const alertMessage = stage === 'recommendation'
        ? `A new recommendation${recommendationAmountCents ? ` (${formatMoney(recommendationAmountCents)})` : ''} is ready for your review.`
        : 'A new live detailing update is available.';
      notification = await queueCustomerLiveAlert({ env, bookingId, eventType:stage === 'recommendation' ? 'job_recommendation_posted' : 'job_progress_update_posted', message:alertMessage, payload:{ update_id:row?.id || null, stage, customer_action_required:customerActionRequired } }).catch(()=>null);
    } else {
      notification = await queueStaffLiveAlert({ env, bookingId, eventType:audience === 'review' ? 'job_progress_update_needs_review' : 'job_private_note_posted', message:audience === 'review' ? 'A live job update is waiting for admin review.' : 'A private staff note was added to a live job.', payload:{ update_id:row?.id || null, stage } }).catch(()=>null);
    }

    return json({ ok: true, update: row, audience, stage, recommendation_amount_cents:recommendationAmountCents || null, notification, schema_fallback_used: usedLegacySchema });
  } catch (err) {
    const status = Number.isInteger(err?.status) ? err.status : 500;
    return json({ error: err?.message || 'Unexpected server error.' }, status);
  }
}

function insertUpdate(env, row) {
  return fetch(`${env.SUPABASE_URL}/rest/v1/job_updates`, { method:'POST', headers:{...serviceHeaders(env), Prefer:'return=representation'}, body:JSON.stringify([row]) });
}
function normalizeCents(value){const n=Number(value||0);if(!Number.isFinite(n)||n<=0)return 0;return Math.round(n>9999?n:n*100);}
function formatMoney(cents){return new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'}).format(Number(cents||0)/100);}
