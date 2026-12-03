-- Disposable local Supabase only. Build 939 introduces no application migration.
create table staff_users (
 id uuid primary key, full_name text, email text, role_code text, is_active boolean,
 password_hash text, created_at timestamptz default now(), updated_at timestamptz default now(),
 can_override_lower_entries boolean default false, can_manage_bookings boolean default false,
 can_manage_blocks boolean default false, can_manage_progress boolean default false,
 can_manage_promos boolean default false, can_manage_staff boolean default false,
 permissions_profile jsonb default '{}', notes text
);
create table staff_auth_sessions (
 id uuid primary key default gen_random_uuid(), staff_user_id uuid references staff_users(id),
 token_hash text unique, expires_at timestamptz, revoked_at timestamptz,
 created_at timestamptz default now(), updated_at timestamptz default now(),
 last_seen_at timestamptz, ip_address text, user_agent text
);
create table bookings (id uuid primary key, progress_token uuid unique, progress_enabled boolean,
 assigned_staff_user_id uuid, assigned_staff_email text, assigned_staff_name text, assigned_to text);
create table booking_staff_assignments (booking_id uuid, staff_user_id uuid, staff_email text, staff_name text);
create table jobsite_intake (booking_id uuid, updated_at timestamptz);
create table booking_events (id uuid primary key default gen_random_uuid(), booking_id uuid,
 event_type text, details jsonb not null default '{}', created_at timestamptz default clock_timestamp());
create table job_media (id uuid primary key, booking_id uuid, stage text, storage_bucket text,
 storage_path text, caption text, created_at timestamptz default now(), visibility text, kind text constraint job_media_kind_check check(kind in ('before','during','after','other')), upload_status text);
grant all on all tables in schema public to service_role;
notify pgrst, 'reload schema';
alter table bookings add column updated_at text,
 add column service_date text,
 add column start_slot text,
 add column status text,
 add column job_status text,
 add column current_workflow_stage text,
 add column detailer_response_status text,
 add column detailer_response_reason text,
 add column customer_name text,
 add column customer_email text,
 add column package_code text,
 add column vehicle_size text,
 add column city text,
 add column service_area text,
 add column service_area_municipality text,
 add column notes text,
 add column trusted_service_latitude text,
 add column trusted_service_longitude text,
 add column trusted_service_coordinate_source text,
 add column trusted_service_coordinate_status text,
 add column trusted_service_coordinate_label text,
 add column trusted_service_geofence_radius_m text,
 add column arrival_device_latitude text,
 add column arrival_device_longitude text,
 add column arrival_geofence_status text,
 add column arrival_distance_m text,
 add column arrival_geofence_checked_at text,
 add column progress_last_staff_viewed_at text,
 add column progress_last_customer_message_at text,
 add column completed_summary_status text,
 add column price_total_cents integer,
 add column dispatched_at text,
 add column arrived_at text,
 add column detailing_started_at text,
 add column detailing_completed_at text,
 add column progress_last_viewed_at text;
create table job_updates (booking_id uuid, id text, created_at text, created_by text, note text, visibility text, thread_status text, stage text, source_channel text, review_status text, customer_action_required text, customer_visible_at text, recommendation_title text, recommendation_amount_cents text, recommendation_status text, customer_decision text, customer_decision_note text, customer_decision_at text, customer_acknowledgement_name text, customer_acknowledged_at text, customer_acknowledgement_version text, linked_payment_request_id text);
alter table job_media add column created_by text,
 add column media_url text,
 add column thread_status text,
 add column source_channel text,
 add column review_status text,
 add column customer_action_required boolean,
 add column customer_visible_at text,
 add column content_type text,
 add column file_size_bytes text,
 add column duration_seconds text,
 add column retention_policy text,
 add column retention_expires_at text,
 add column gallery_reuse_status text,
 add column vehicle_history_reuse_status text;
create table job_signoffs (booking_id uuid, id text, signer_type text, signer_name text, signer_email text, notes text, signed_at text, user_agent text, signature_data_url text);
create table job_completion_checklists (booking_id uuid, id text);
create table catalog_inventory_movements (booking_id uuid, id text, created_at text, item_key text, item_name text, qty_delta text, note text, movement_type text);
grant all on all tables in schema public to service_role;
notify pgrst, 'reload schema';
-- Private original registration for the capture-time journey.
alter table job_media alter column id set default gen_random_uuid(),
 add column upload_session_id uuid, add column staff_user_id uuid,
 add column approved_by_staff_user_id uuid, add column approved_by_staff_name text,
 add column requires_admin_review boolean;
create table live_upload_sessions (
 id uuid primary key default gen_random_uuid(), booking_id uuid, staff_user_id uuid,
 storage_path text, storage_bucket text, content_type text, file_size_bytes integer,
 status text, updated_at timestamptz default now(), completed_at timestamptz, progress_percent integer
);
grant all on live_upload_sessions to service_role;
notify pgrst, 'reload schema';
