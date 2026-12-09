-- V11.10 finalization candidate. Private, immutable, receipt-linked evidence.
begin;
create table public.rosie_demo_verify_v1110 (
 plan_id text not null, run_id uuid not null, slot_id text not null, sha256 text not null,
 byte_length integer not null check(byte_length between 57 and 20971520),
 verified_at timestamptz not null default now(),
 primary key(plan_id,run_id,slot_id),
 foreign key(plan_id,slot_id) references public.rosie_demo_receipt_v119(plan_id,slot_id)
);
create table public.rosie_demo_history_v1110 (
 plan_id text primary key references public.rosie_demo_release_v1110(plan_id),
 fixtures jsonb not null,
 check(fixtures->'synthetic'='true'::jsonb and fixtures->'private_demo_only'='true'::jsonb)
);
alter table public.rosie_demo_verify_v1110 enable row level security;
alter table public.rosie_demo_history_v1110 enable row level security;
revoke all on public.rosie_demo_verify_v1110,public.rosie_demo_history_v1110 from public,anon,authenticated,service_role;
grant select,insert on public.rosie_demo_verify_v1110,public.rosie_demo_history_v1110 to service_role;
-- Prevent release without the fresh witness checks.
create function public.rosie_demo_finalize_v1110(p_plan text,p_actor uuid,p_manifest text,p_run uuid,p_fixtures jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $body$
declare n integer; result jsonb; existing jsonb;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_plan,0));
 select jsonb_array_length(dataset->'media_selection') into n from public.rosie_demo_stage_v119
 where plan_id=p_plan and actor_id=p_actor and manifest_sha256=p_manifest;
 if not found then raise exception 'Plan identity mismatch'; end if;
 if (select count(*) from public.rosie_demo_verify_v1110 w join public.rosie_demo_receipt_v119 r using(plan_id,slot_id)
 where w.plan_id=p_plan and w.run_id=p_run and w.sha256=r.sha256 and w.byte_length=r.byte_length and w.verified_at>=now()-interval '24 hours')<>n
 then raise exception 'Fresh storage witness incomplete'; end if;
 if p_fixtures->'synthetic' is distinct from 'true'::jsonb or p_fixtures->'private_demo_only' is distinct from 'true'::jsonb
 or jsonb_array_length(p_fixtures->'profiles') is distinct from 30 or jsonb_array_length(p_fixtures->'history') is distinct from 240
 or jsonb_array_length(p_fixtures->'bookings') is distinct from 90 or jsonb_array_length(p_fixtures->'scenarios') is distinct from 8
 then raise exception 'Invalid synthetic fixture contract'; end if;
 if exists(select 1 from jsonb_array_elements((p_fixtures->'profiles')||(p_fixtures->'history')||(p_fixtures->'bookings')||(p_fixtures->'scenarios')) f
 where f->'synthetic' is distinct from 'true'::jsonb or f->'payment_enabled' is distinct from 'false'::jsonb or f->'send_notifications' is distinct from 'false'::jsonb or f->'operational_evidence' is distinct from 'false'::jsonb)
 then raise exception 'Unsafe fixture'; end if;
 result:=public.rosie_demo_associate_v1110(p_plan,p_actor,p_manifest);
 insert into public.rosie_demo_history_v1110(plan_id,fixtures) values(p_plan,p_fixtures) on conflict(plan_id) do nothing;
 select fixtures into existing from public.rosie_demo_history_v1110 where plan_id=p_plan;
 if existing is distinct from p_fixtures then raise exception 'Existing fixture conflict'; end if;
 return result||jsonb_build_object('history',240,'booking_scenarios',90,'exception_scenarios',8,'storage_witness_count',n,'storage_witness_window_hours',24);
end $body$;
revoke all on function public.rosie_demo_finalize_v1110(text,uuid,text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rosie_demo_finalize_v1110(text,uuid,text,uuid,jsonb) to service_role;
commit;
