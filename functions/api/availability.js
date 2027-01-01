// /functions/api/availability.js
// Build 368: availability includes read-only capacity/calendar/travel intelligence.
// Existing AM/PM booleans remain authoritative; checkout revalidates collisions before booking.
//
// GET /api/availability?date=YYYY-MM-DD&service_area=<optional>&start_slot=<optional>&duration_slots=<optional>
// Returns existing availability fields plus capacity_intelligence.

import { loadEditableSetting } from "./_lib/editable-settings.js";
import { serviceHeaders } from "./_lib/staff-auth.js";
import { loadPricingCatalog } from "./_lib/pricing-catalog.js";
import { buildCapacityCalendarIntelligence, resolveTravelContext } from "./_lib/capacity-calendar-intelligence.js";
import { evaluateCapacity738, validBookingDate738 } from "./_lib/booking-capacity-v738.js";

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestGet({ request, env }) {
  try {
    const url = new URL(request.url);
    const date = (url.searchParams.get("date") || "").trim();
    const requestedServiceArea = (url.searchParams.get("service_area") || "").trim();
    const requestedStartSlot = (url.searchParams.get("start_slot") || "").trim();
    const requestedDurationSlots = (url.searchParams.get("duration_slots") || "").trim();

    if (!validBookingDate738(date)) {
      return json({ ok: false, error: "Missing or invalid date (YYYY-MM-DD)" }, 400);
    }

    const SUPABASE_URL = env.SUPABASE_URL;
    const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;

    if (!SUPABASE_URL || !SERVICE_KEY) {
      return json({ ok: false, error: "Server not configured (Supabase env vars missing)" }, 500);
    }

    const supaGet = async (path) => {
      const res = await fetch(`${SUPABASE_URL}${path}`, {
        method: "GET",
        headers: {
          apikey: SERVICE_KEY,
          Authorization: `Bearer ${SERVICE_KEY}`,
          Accept: "application/json",
        },
      });
      const text = await res.text();
      const data = text ? safeJson(text) : null;
      if (!res.ok) return { ok: false, status: res.status, data, raw: text };
      return { ok: true, status: res.status, data };
    };

    const businessHours = await loadBusinessHoursStatus(env, date);
    const holidayClosed = businessHours?.is_closed === true;
    const travelContext = await loadRequestedTravelContext(env, requestedServiceArea);
    const minimumLeadDays = await loadMinimumLeadDays738(env);

    // ---- 1) Full-day block? ----
    const dayBlock = await supaGet(
      `/rest/v1/date_blocks?select=blocked_date,reason&blocked_date=eq.${encodeURIComponent(date)}`
    );

    if (!dayBlock.ok || !Array.isArray(dayBlock.data)) {
      return json({ ok: false, error: "Supabase error (date_blocks)", details: dayBlock }, 502);
    }

    if (Array.isArray(dayBlock.data) && dayBlock.data.length > 0) {
      const reason = dayBlock.data[0]?.reason ?? "Blocked";
      const capacity = evaluateCapacity738({ date, dateBlocks: dayBlock.data, businessHours, minimumLeadDays,
        requestedStartSlot, requestedDurationSlots });
      return json({
        ok: true,
        date,
        blocked: true,
        reason,
        AM: false,
        PM: false,
        business_hours: businessHours,
        business_hours_conflict: holidayClosed,
        capacity_reconciliation_738: capacity,
        capacity_intelligence: buildCapacityCalendarIntelligence({
          AM: false,
          PM: false,
          blocked: true,
          reason,
          businessHours,
          requestedStartSlot,
          requestedDurationSlots,
          travelContext
        }),
      });
    }

    // ---- 2) Slot blocks ----
    const slotBlocks = await supaGet(
      `/rest/v1/slot_blocks?select=blocked_date,slot,reason&blocked_date=eq.${encodeURIComponent(date)}`
    );

    if (!slotBlocks.ok || !Array.isArray(slotBlocks.data)) {
      return json({ ok: false, error: "Supabase error (slot_blocks)", details: slotBlocks }, 502);
    }

    const slots = Array.isArray(slotBlocks.data) ? slotBlocks.data : [];

    // ---- 3) Bookings reserve slots ----
    const bookings = await supaGet(
      `/rest/v1/bookings?select=id,status,job_status,start_slot,duration_slots&service_date=eq.${encodeURIComponent(date)}&status=in.(pending,confirmed)`
    );

    if (!bookings.ok || !Array.isArray(bookings.data)) {
      return json({ ok: false, error: "Supabase error (bookings)", details: bookings }, 502);
    }

    const capacity = evaluateCapacity738({ date, bookings: bookings.data, slotBlocks: slots, businessHours,
      minimumLeadDays, requestedStartSlot, requestedDurationSlots });
    const { AM, PM } = capacity;

    const reason = holidayClosed ? (businessHours?.reason || businessHours?.hours_label || "Closed by business-hours settings")
      : capacity.reasons.includes("lead_time_not_met") ? "Minimum booking lead time not met" : null;
    return json({
      ok: true,
      date,
      blocked: holidayClosed,
      reason,
      AM,
      PM,
      business_hours: businessHours,
      business_hours_conflict: holidayClosed,
      capacity_reconciliation_738: capacity,
      capacity_intelligence: buildCapacityCalendarIntelligence({
        AM,
        PM,
        blocked: holidayClosed,
        reason,
        businessHours,
        slotBlockReasons: slots,
        activeBookingCount: Array.isArray(bookings.data) ? bookings.data.length : 0,
        requestedStartSlot,
        requestedDurationSlots,
        travelContext
      }),
    });

  } catch (e) {
    return json({ ok: false, error: "Server error", details: String(e) }, 500);
  }
}

async function loadRequestedTravelContext(env, requestedServiceArea) {
  if (!requestedServiceArea) return null;
  try {
    const catalog = await loadPricingCatalog(env);
    return resolveTravelContext(catalog, requestedServiceArea);
  } catch {
    // Travel context is descriptive only. Never fail or alter slot availability if it cannot load.
    return null;
  }
}

async function loadMinimumLeadDays738(env) {
  try {
    const catalog = await loadPricingCatalog(env);
    return catalog?.booking_rules?.minimum_lead_days ?? 0;
  } catch { return 0; }
}

export async function loadBusinessHoursStatus(env, dateText) {
  const fallback = {
    date: dateText,
    day: dayKeyForDate(dateText),
    is_closed: false,
    hours_label: "By appointment",
    reason: null,
    source_status: "unavailable",
    warning: null,
  };

  try {
    const loaded = await loadEditableSetting(env, "business_hours_holidays", { headers: serviceHeaders(env) });
    const value = loaded?.value && typeof loaded.value === "object" ? loaded.value : {};
    const closures = Array.isArray(value.holiday_closures) ? value.holiday_closures : [];
    const closure = closures.find((item) => {
      const raw = String(item?.date || item?.day || item?.closure_date || "").slice(0, 10);
      return raw === dateText;
    }) || null;
    const day = dayKeyForDate(dateText);
    const hoursLabel = value.hours && typeof value.hours === "object" ? String(value.hours[day] || "By appointment") : "By appointment";
    const closedByHours = /\bclosed\b/i.test(hoursLabel);
    const closed = !!closure || closedByHours;
    return {
      date: dateText,
      day,
      is_closed: closed,
      hours_label: closure ? (closure.label || closure.reason || "Closed") : hoursLabel,
      reason: closure ? (closure.reason || closure.label || "Holiday closure") : (closedByHours ? hoursLabel : null),
      closure,
      source_status: loaded?.source_status || loaded?.source || "fallback",
      timezone: value.timezone || "America/Toronto",
      notes: value.notes || null,
    };
  } catch (error) {
    return { ...fallback, warning: String(error?.message || error) };
  }
}

function dayKeyForDate(dateText) {
  try {
    return new Date(`${dateText}T12:00:00`).toLocaleDateString("en-CA", { weekday: "long" }).toLowerCase();
  } catch {
    return "unknown";
  }
}

function safeJson(text) {
  try { return JSON.parse(text); } catch { return { raw: text }; }
}

function corsHeaders() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,authorization",
  };
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", ...corsHeaders() },
  });
}

