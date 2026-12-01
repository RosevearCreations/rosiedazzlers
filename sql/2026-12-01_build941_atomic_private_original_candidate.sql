-- Build 941 candidate: disposable fixture first. No existing records rewritten.
begin;
alter table public.booking_events add column if not exists payload jsonb,
  add column if not exists actor_name text, add column if not exists event_note text;
alter table public.live_upload_sessions add column if not exists media_kind text;
alter table public.job_media drop constraint if exists job_media_kind_check;
alter table public.job_media add constraint job_media_kind_check
  check(kind in ('before','during','after','other','photo','video'));
create unique index if not exists rosie941_original_booking_hash_uq
  on public.booking_events(booking_id,lower(payload->>'original_sha256'))
  where event_type='detailer_original_photo_v747' and payload->>'original_sha256' is not null;
create unique index if not exists rosie941_private_session_uq on public.job_media(booking_id,upload_session_id)
  where upload_session_id is not null and storage_path like 'jobs/%/v747/%';
-- Called only by the authenticated, booking-scoped server endpoint after storage verification.
-- Media, provenance and completion commit together. No legacy fallback or orphan repair by guessing.
create or replace function public.rosie941_commit_private_original(
  p_media jsonb,p_receipt jsonb,p_expected_updated_at timestamptz
) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  m public.job_media%rowtype;
  s public.live_upload_sessions%rowtype;
  i public.jobsite_intake%rowtype;
  e public.booking_events%rowtype;
  saved public.job_media%rowtype;
  proof jsonb;
  original_hash text;
begin
  m := jsonb_populate_record(null::public.job_media,p_media);
  proof := p_receipt->'payload';
  original_hash := lower(proof->>'original_sha256');
  if m.booking_id is null or m.upload_session_id is null or m.staff_user_id is null
    or m.visibility is distinct from 'internal' or coalesce(m.kind,'') not in ('photo','video')
    or coalesce(m.stage,'') not in ('arrival','pre_existing','during','final','issue','general')
    or (m.stage in ('arrival','pre_existing','final') and m.kind<>'photo')
    or (m.kind='photo' and (original_hash is null or original_hash !~ '^[0-9a-f]{64}$'))
    or p_receipt->>'event_type' is distinct from 'detailer_original_photo_v747'
    or p_receipt->>'booking_id' is distinct from m.booking_id::text
    or proof->>'upload_session_id' is distinct from m.upload_session_id::text
    or proof->>'original_storage_bucket' is distinct from m.storage_bucket
    or proof->>'original_storage_path' is distinct from m.storage_path
    or proof->>'authentic_stage' is distinct from m.stage
    or proof->'privacy_review'->>'faces_plates_addresses_checked' is distinct from 'true'
    or coalesce(proof->'privacy_review'->>'finding','') not in ('clear','sensitive_private')
    or proof->>'public_gallery_approved' is distinct from 'false'
    or proof->>'marketing_approved' is distinct from 'false'
  then return jsonb_build_object('state','invalid'); end if;
  perform pg_advisory_xact_lock(hashtextextended('rosie941:'||m.booking_id::text,0));
  select * into s from public.live_upload_sessions
    where id=m.upload_session_id and booking_id=m.booking_id for update;
  if not found or s.updated_at is distinct from p_expected_updated_at
    or coalesce(s.status,'') not in ('prepared','uploading','failed')
    or s.staff_user_id is distinct from m.staff_user_id
    or s.storage_bucket is distinct from m.storage_bucket
    or s.storage_path is distinct from m.storage_path
    or s.content_type is distinct from m.content_type
    or s.file_size_bytes::bigint is distinct from m.file_size_bytes::bigint
    or coalesce(s.media_kind,case when s.content_type like 'video/%' then 'video' else 'image' end)
      is distinct from (case when m.kind='video' then 'video' else 'image' end)
    or m.storage_path not like ('jobs/'||m.booking_id::text||'/v747/'||m.stage||'/%')
  then return jsonb_build_object('state','commit_conflict'); end if;
  select * into i from public.jobsite_intake where booking_id=m.booking_id for update;
  if not found then return jsonb_build_object('state','consent_stale'); end if;
  select * into e from public.booking_events where booking_id=m.booking_id
    and event_type='detailer_onsite_setup_v746' order by created_at desc,id desc limit 1;
  if not found or e.id::text is distinct from proof->>'consent_receipt_id'
    or e.payload->>'photo_consent' is distinct from 'internal_job_evidence'
    or e.payload->>'intake_revision' is distinct from proof->>'consent_intake_revision'
    or i.updated_at is distinct from (proof->>'consent_intake_revision')::timestamptz
  then return jsonb_build_object('state','consent_stale'); end if;
  if exists(select 1 from public.job_media where booking_id=m.booking_id and upload_session_id=m.upload_session_id)
    then return jsonb_build_object('state','commit_conflict'); end if;
  if m.kind='photo' and exists(select 1 from public.booking_events where booking_id=m.booking_id
      and event_type='detailer_original_photo_v747' and lower(payload->>'original_sha256')=original_hash)
    then return jsonb_build_object('state','authentic_photo_conflict'); end if;
  if m.stage='final' and not exists(select 1 from public.job_media b
      where b.booking_id=m.booking_id and b.kind='photo' and b.stage in ('arrival','pre_existing') and b.upload_status='complete')
    then return jsonb_build_object('state','authentic_photo_conflict'); end if;
  insert into public.job_media(booking_id,staff_user_id,created_by,kind,caption,media_url,visibility,stage,
    source_channel,customer_action_required,storage_bucket,storage_path,content_type,file_size_bytes,duration_seconds,
    upload_status,upload_session_id,retention_policy,retention_expires_at,review_status,requires_admin_review,
    customer_visible_at,gallery_reuse_status,vehicle_history_reuse_status)
    values(m.booking_id,m.staff_user_id,m.created_by,m.kind,m.caption,
      'storage://'||m.storage_bucket||'/'||m.storage_path,'internal',m.stage,m.source_channel,false,
      m.storage_bucket,m.storage_path,m.content_type,m.file_size_bytes,m.duration_seconds,'complete',
      m.upload_session_id,m.retention_policy,m.retention_expires_at,'not_required',false,null,'not_queued','not_queued')
    returning * into saved;
  proof := jsonb_set(proof,'{job_media_id}',to_jsonb(saved.id));
  insert into public.booking_events(booking_id,event_type,actor_name,event_note,payload,details)
    values(m.booking_id,'detailer_original_photo_v747',p_receipt->>'actor_name',p_receipt->>'event_note',proof,proof);
  update public.live_upload_sessions set status='complete',progress_percent=100,
    completed_at=clock_timestamp(),updated_at=clock_timestamp() where id=s.id;
  return jsonb_build_object('state','committed','media',to_jsonb(saved));
exception when unique_violation then
  return jsonb_build_object('state','commit_conflict');
end;
$$;
revoke all on function public.rosie941_commit_private_original(jsonb,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.rosie941_commit_private_original(jsonb,jsonb,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
