import {isTaskNote1126} from '../../assets/detailer-service-tasks-v1126.mjs';
import { requireStaffAccess, serviceHeaders, json, methodNotAllowed, cleanText, isUuid } from "./_lib/staff-auth.js";
import { resolveBookingIdByToken } from "./_lib/social-dispatch.js";

export async function onRequestOptions() { return new Response("", { status: 204, headers: corsHeaders() }); }
export async function onRequestGet() { return withCors(methodNotAllowed()); }

export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    const body = await request.json().catch(() => ({}));
    const booking_id = String(body.booking_id || "").trim();
    const token = String(body.token || "").trim();
    const note = cleanText(body.note);
    const visibility = String(body.visibility || "customer").trim().toLowerCase();
    const resolvedBookingId = isUuid(booking_id) ? booking_id : await resolveBookingIdByToken({ env, token });
    if (!resolvedBookingId) return withCors(json({ error: "Invalid booking_id or token." }, 400));
    if (!note) return withCors(json({ error: "Missing note." }, 400));
    if (isTaskNote1126(note)) return withCors(json({error:'Service checklist progress must use the assigned-job workflow.'},403));
    if (!["customer", "internal"].includes(visibility)) return withCors(json({ error: "Invalid visibility." }, 400));

    const access = await requireStaffAccess({ request, env, body: { ...body, booking_id: resolvedBookingId }, capability: "work_booking", bookingId: resolvedBookingId, allowLegacyAdminFallback: true });
    if (!access.ok) return withCors(access.response);
    const actor = access.actor || {};

    const insertRes = await fetch(`${env.SUPABASE_URL}/rest/v1/job_updates`, {
      method: "POST",
      headers: { ...serviceHeaders(env), Prefer: "return=representation" },
      body: JSON.stringify([{ booking_id: resolvedBookingId, created_by: actor.full_name || actor.email || cleanText(body.created_by) || "Staff", note, visibility, staff_user_id: actor.id || null }])
    });

    if (!insertRes.ok) return withCors(json({ error: `Could not save update. ${await insertRes.text()}` }, 500));
    const rows = await insertRes.json().catch(() => []);
    return withCors(json({ ok: true, message: "Update posted.", update: Array.isArray(rows) ? rows[0] || null : null }));
  } catch (err) {
    return withCors(json({ error: err?.message || "Unexpected server error." }, 500));
  }
}

function corsHeaders() { return { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type, x-admin-password, x-staff-email, x-staff-user-id", "Cache-Control": "no-store" }; }
function withCors(response) { const headers = new Headers(response.headers || {}); for (const [k,v] of Object.entries(corsHeaders())) headers.set(k,v); return new Response(response.body, { status: response.status, statusText: response.statusText, headers }); }
