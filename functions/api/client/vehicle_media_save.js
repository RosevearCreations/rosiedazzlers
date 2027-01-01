import {GARAGE_ROUTE,garageURL,parseGarageURL,objectURL,assertGarageBucket,verifyGarageImagePrefix} from '../_lib/garage-private-v1111.js';
import { getCurrentCustomerSession, serviceHeaders } from "../_lib/customer-session.js";
import { scoreVehicleMedia, normalizeOrientation } from "../_lib/vehicle-media-scoring.js";
export async function onRequestOptions(){ return new Response(null, { status:204, headers:corsHeaders() }); }
export async function onRequestPost(context){
  const { request, env } = context;
  if(request.headers.has('Origin')&&request.headers.get('Origin')!==new URL(request.url).origin)return withCors(json({error:'Same-origin request required.'},403));
  try {
    const current = await getCurrentCustomerSession({ env, request });
    if (!current?.customer_profile?.id) return withCors(json({ error:'Unauthorized.' },401));
    const body = await request.json().catch(()=>({}));
    const vehicle_id = String(body.vehicle_id || '').trim();
    const media_url = cleanText(body.media_url);
    const media_kind = normalizeKind(body.media_kind || body.kind);
    const capture_role = cleanText(body.capture_role);
    const caption = cleanText(body.caption);
    const alt_text = cleanText(body.alt_text);
    const image_title = cleanText(body.image_title);
    const crop_history = normalizeCropHistory(body.crop_history);
    const media_analysis = normalizeMediaAnalysis(body.media_analysis);
    const media_width_px = normalizePositiveInt(body.media_width_px ?? body.width_px);
    const media_height_px = normalizePositiveInt(body.media_height_px ?? body.height_px);
    const media_orientation = normalizeOrientation(body.media_orientation ?? body.orientation, media_width_px, media_height_px);
    const set_as_garage = body.set_as_garage === true || ['front','back'].includes(String(body.capture_role||'').toLowerCase());
    if (!vehicle_id) return withCors(json({ error:'vehicle_id is required.' },400));
    if (!media_url) return withCors(json({ error:'media_url is required.' },400));
    if (!media_kind) return withCors(json({ error:'Invalid media kind.' },400));
    const headers = serviceHeaders(env);
    const [vRes, mediaRes] = await Promise.all([
      fetch(`${env.SUPABASE_URL}/rest/v1/customer_vehicles?select=id,customer_profile_id,garage_display_media_url&customer_profile_id=eq.${encodeURIComponent(current.customer_profile.id)}&id=eq.${encodeURIComponent(vehicle_id)}&limit=1`, { headers }),
      fetch(`${env.SUPABASE_URL}/rest/v1/customer_vehicle_media?select=id,media_kind,is_deleted,capture_role,media_url,media_analysis&vehicle_id=eq.${encodeURIComponent(vehicle_id)}&customer_profile_id=eq.${encodeURIComponent(current.customer_profile.id)}&is_deleted=eq.false&order=created_at.asc`, { headers })
    ]);
    const vRows = await vRes.json().catch(()=>[]);
    const vehicle = Array.isArray(vRows)?vRows[0]||null:null;
    if (!vRes.ok || !vehicle) return withCors(json({ error:'Vehicle not found.' },404));
    if(!media_url.startsWith(GARAGE_ROUTE))return withCors(json({error:'Select and upload your media using the private garage uploader.'},400));
    const receiptURL=`${env.SUPABASE_URL}/rest/v1/customer_vehicle_media?select=*&customer_profile_id=eq.${encodeURIComponent(current.customer_profile.id)}&vehicle_id=eq.${encodeURIComponent(vehicle_id)}&media_url=eq.${encodeURIComponent(media_url)}&is_deleted=eq.false&limit=2`;
    const getReceipt=async()=>{const prior=await fetch(receiptURL,{headers}); if(!prior.ok)throw Error('Media receipt check failed.'); const rows=await prior.json();if(!Array.isArray(rows)||rows.length>1)throw Error('Media receipt check failed.');return rows[0]||null;};
    const reused=media=>withCors(json({ok:true,media,reused:true,garage_display_updated:set_as_garage&&media_kind==='photo'?vehicle.garage_display_media_url===media_url:null}));
    {
 const parsed=parseGarageURL(media_url,String(current.customer_profile.id),vehicle_id);
 if(!parsed||garageURL(parsed.key)!==media_url||((media_kind==='video')!==parsed.mime.startsWith('video/')))return withCors(json({error:'Invalid private media reference.'},400));
 if(!await assertGarageBucket(env,headers))return withCors(json({error:'Private garage storage unavailable.'},503));
 const check=await fetch(objectURL(env,parsed.key),{method:'HEAD',headers});
 const storedSize=Number(check.headers.get('content-length'));
 if(!check.ok||check.headers.get('content-type')?.split(';')[0]!==parsed.mime||!Number.isSafeInteger(storedSize)||storedSize<=0||storedSize>40*1024*1024)return withCors(json({error:'Private media has not been verified.'},400));
 let existing;try{existing=await getReceipt();}catch{return withCors(json({error:'Media receipt check failed.'},503));}if(existing)return reused(existing);
 if(media_kind==='photo'&&!await verifyGarageImagePrefix(env,headers,parsed,storedSize))return withCors(json({error:'Uploaded image bytes do not match a supported display format. Select the original photo again.'},400));
 }
 if(!mediaRes?.ok)return withCors(json({error:'Existing media could not be checked.'},503));
    const existingMedia=await mediaRes.json();if(!Array.isArray(existingMedia))return withCors(json({error:'Existing media could not be checked.'},503));
    const existingPhotoCount = Array.isArray(existingMedia) ? existingMedia.filter((row)=>String(row?.media_kind||'photo').toLowerCase()==='photo' && row?.is_deleted !== true).length : 0;
    const is_first_image = media_kind === 'photo' && existingPhotoCount === 0;

    const scoring = scoreVehicleMedia({
      mediaUrl: media_url,
      mediaKind: media_kind,
      altText: alt_text,
      imageTitle: image_title,
      caption,
      widthPx: media_width_px,
      heightPx: media_height_px,
      orientation: media_orientation,
      cropHistory: crop_history,
      mediaAnalysis: media_analysis,
      existingMedia,
      captureRole: capture_role,
      isFirstImage: is_first_image
    });

    if (scoring.reject_save) {
      return withCors(json({
        error: scoring.failures?.[0] || 'Uploaded media did not pass validation.',
        validation_errors: Array.isArray(scoring.failures) ? scoring.failures : [],
        media_score: scoring.score,
        media_score_label: scoring.label,
        media_score_status: scoring.status,
        checks: scoring.checks || null
      },400));
    }

    const payload = {
      id: await mediaReceiptIdV1137(media_url),
      customer_profile_id: current.customer_profile.id,
      vehicle_id,
      media_kind,
      media_url,
      capture_role,
      caption,
      alt_text,
      image_title,
      crop_history,
      media_width_px,
      media_height_px,
      media_orientation,
      media_analysis,
      is_primary: body.is_primary === true,
      is_deleted: false,
      uploaded_by_customer: true,
      media_score: scoring?.score ?? null,
      media_score_label: scoring?.label ?? null,
      media_score_status: scoring?.status || 'pending',
      updated_at: new Date().toISOString()
    };
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/customer_vehicle_media`, { method:'POST', headers:{ ...headers, Prefer:'return=representation' }, body: JSON.stringify([payload]) });
    if (!res.ok) {
      if(res.status===409){let existing;try{existing=await getReceipt();}catch{return withCors(json({error:'Media receipt check failed.'},503));}if(existing)return reused(existing);}
      return withCors(json({error:'Could not save vehicle media. Retry the same upload.'},res.status===409?409:503));
    }
    const rows = await res.json().catch(()=>[]);
    const media = Array.isArray(rows)?rows[0]||null:null;

    if(!media?.id)return withCors(json({error:'Media receipt could not be confirmed. Retry the same upload.'},503));
    let garage_display_updated=null;
    if (set_as_garage && media_kind === 'photo') {
      garage_display_updated=false;
      try{
        const p=await fetch(`${env.SUPABASE_URL}/rest/v1/customer_vehicles?id=eq.${encodeURIComponent(vehicle_id)}&customer_profile_id=eq.${encodeURIComponent(current.customer_profile.id)}&garage_display_media_url=${vehicle.garage_display_media_url?'eq.'+encodeURIComponent(vehicle.garage_display_media_url):'is.null'}`, { method:'PATCH', headers:{ ...headers, Prefer:'return=representation' }, body: JSON.stringify({ garage_display_media_url: media_url, garage_display_media_kind: media_kind, updated_at: new Date().toISOString() }) });
        if(p.ok){const rows=await p.json();garage_display_updated=Array.isArray(rows)&&rows.length===1&&rows[0].garage_display_media_url===media_url;}
      }catch{}
    }
    return withCors(json({ ok:true, media, garage_display_updated, media_score: scoring?.score ?? null, media_score_label: scoring?.label ?? null, media_score_status: scoring?.status || null, checks: scoring?.checks || null, media_analysis }));
  } catch(err){ return withCors(json({ error: err?.message || 'Unexpected server error.' },500)); }
}
// The private reference includes a server-issued random token, owner and vehicle.
 // Stable UUID from a namespaced SHA-256 digest uses the existing primary key
 // to serialize concurrent retries, without changing or migrating the schema.
export async function mediaReceiptIdV1137(mediaURL){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('rosie-garage-media-receipt-v1137:'+mediaURL))).slice(0,16);
 bytes[6]=(bytes[6]&15)|128;bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
function cleanText(v){ const s=String(v??'').trim(); return s||null; }
function normalizeKind(v){ const s=String(v||'photo').trim().toLowerCase(); if(['photo','image'].includes(s)) return 'photo'; if(s==='video') return 'video'; return null; }
function normalizePositiveInt(v){ const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : null; }
function normalizeMediaAnalysis(value){ if (value == null || value === '') return null; if (typeof value === 'string') { try { value = JSON.parse(value); } catch { return { raw:value.trim() }; } } return value && typeof value === 'object' ? value : null; }
function normalizeCropHistory(value){
  if (value == null || value === '') return null;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch { return value.trim() ? { raw:value.trim() } : null; }
  }
  if (Array.isArray(value)) return value.length ? value : null;
  if (typeof value === 'object') return Object.keys(value).length ? value : null;
  return null;
}
function json(data,status=200){ return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}}); }
function corsHeaders(){ return {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type','Cache-Control':'no-store'}; }
function withCors(response){ const headers=new Headers(response.headers||{}); for(const [k,v] of Object.entries(corsHeaders())) headers.set(k,v); return new Response(response.body,{status:response.status,statusText:response.statusText,headers}); }
