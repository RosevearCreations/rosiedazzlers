-- V11.10 candidate: immutable private demo association. Not a hosted migration yet.
-- Prerequisite: V11.9 staging schema and independently verified private storage.
begin;
create table public.rosie_demo_release_v1110 (
 plan_id text primary key references public.rosie_demo_stage_v119(plan_id),
 actor_id uuid not null, manifest_sha256 text not null check(manifest_sha256 ~ '^[0-9a-f]{64}$'),
 media_count integer not null check(media_count between 30 and 1102),
 created_at timestamptz not null default now()
);
create table public.rosie_demo_location_v1110 (
 plan_id text references public.rosie_demo_release_v1110(plan_id), seed_id text not null, details jsonb not null,
 primary key(plan_id,seed_id)
);
create table public.rosie_demo_customer_v1110 (
 plan_id text references public.rosie_demo_release_v1110(plan_id), seed_id text not null, location_id text not null, details jsonb not null,
 primary key(plan_id,seed_id),
 foreign key(plan_id,location_id) references public.rosie_demo_location_v1110(plan_id,seed_id)
);
create table public.rosie_demo_vehicle_v1110 (
 plan_id text references public.rosie_demo_release_v1110(plan_id), seed_id text not null, customer_id text not null, location_id text not null, details jsonb not null,
 primary key(plan_id,seed_id), unique(plan_id,seed_id,customer_id),
 foreign key(plan_id,customer_id) references public.rosie_demo_customer_v1110(plan_id,seed_id),
 foreign key(plan_id,location_id) references public.rosie_demo_location_v1110(plan_id,seed_id)
);
create table public.rosie_demo_service_v1110 (
 plan_id text references public.rosie_demo_release_v1110(plan_id), seed_id text not null, vehicle_id text not null, customer_id text not null, details jsonb not null,
 primary key(plan_id,seed_id), unique(plan_id,seed_id,vehicle_id),
 foreign key(plan_id,vehicle_id,customer_id) references public.rosie_demo_vehicle_v1110(plan_id,seed_id,customer_id)
);
create table public.rosie_demo_photo_v1110 (
 plan_id text references public.rosie_demo_release_v1110(plan_id), slot_id text not null, vehicle_id text not null, service_id text not null, details jsonb not null,
 primary key(plan_id,slot_id),
 foreign key(plan_id,slot_id) references public.rosie_demo_receipt_v119(plan_id,slot_id),
 foreign key(plan_id,service_id,vehicle_id) references public.rosie_demo_service_v1110(plan_id,seed_id,vehicle_id)
);
do $$
declare t text;
begin
 foreach t in array array['rosie_demo_release_v1110','rosie_demo_location_v1110','rosie_demo_customer_v1110','rosie_demo_vehicle_v1110','rosie_demo_service_v1110','rosie_demo_photo_v1110'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert on public.%I to service_role',t);
 end loop;
end $$;
create function public.rosie_demo_associate_v1110(p_plan text,p_actor uuid,p_manifest text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare d jsonb; s jsonb; n integer; found_release public.rosie_demo_release_v1110%rowtype;
begin
 -- Called only by authenticated server-side orchestration after fresh storage readback.
 -- This function proves atomic DB association, not external storage availability.
 if p_plan is null or p_actor is null or p_manifest is null then raise exception 'Missing association identity'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_plan,0));
 select dataset,summary into d,s from public.rosie_demo_stage_v119 where plan_id=p_plan and actor_id=p_actor and manifest_sha256=p_manifest;
 if not found then raise exception 'Plan identity mismatch'; end if;
 if d->>'dataset_id' is distinct from 'RD-IMG-001-V11.7-DEMO' or d->>'publication' is distinct from 'private_demo_only' or d->'synthetic' is distinct from 'true'::jsonb or s->'stage_complete' is distinct from 'true'::jsonb then raise exception 'Unsafe manifest'; end if;
 if jsonb_array_length(d->'accounts') is distinct from 24 or jsonb_array_length(d->'locations') is distinct from 24 or jsonb_array_length(d->'vehicles') is distinct from 30 or jsonb_array_length(d->'service_scenarios') is distinct from 30 then raise exception 'Invalid entity counts'; end if;
 n:=jsonb_array_length(d->'media_selection');
 if n is null or n not between 30 and 1102 or (s->>'ready_media')::integer is distinct from n or jsonb_array_length(d->'slots') is distinct from n then raise exception 'Invalid media count'; end if;
 if (select count(*) from public.rosie_demo_receipt_v119 where plan_id=p_plan)<>n or
 (select count(distinct m->>'slot_id') from jsonb_array_elements(d->'media_selection') m)<>n or
 exists(select 1 from jsonb_array_elements(d->'media_selection') m left join public.rosie_demo_receipt_v119 r on r.plan_id=p_plan and r.slot_id=m->>'slot_id' where r.slot_id is null or r.sha256 is distinct from m->>'sha256' or m->'public' is distinct from 'false'::jsonb or m->'synthetic' is distinct from 'true'::jsonb or m->'owner_visual_acceptance' is distinct from 'true'::jsonb or m->'plate_review_required' is distinct from 'false'::jsonb or m->'reference_review_required' is distinct from 'false'::jsonb) then raise exception 'Incomplete or unsafe receipts'; end if;
 select * into found_release from public.rosie_demo_release_v1110 where plan_id=p_plan;
 if found then
 if found_release.actor_id<>p_actor or found_release.manifest_sha256<>p_manifest or found_release.media_count<>n then raise exception 'Existing release conflict'; end if;
 else
 insert into public.rosie_demo_release_v1110(plan_id,actor_id,manifest_sha256,media_count) values(p_plan,p_actor,p_manifest,n);
 insert into public.rosie_demo_location_v1110 select p_plan,x->>'seed_id',x from jsonb_array_elements(d->'locations') x;
 insert into public.rosie_demo_customer_v1110 select p_plan,x->>'seed_id',x->>'service_location_id',x from jsonb_array_elements(d->'accounts') x;
 insert into public.rosie_demo_vehicle_v1110 select p_plan,x->>'seed_id',x->>'account_id',x->>'location_id',x from jsonb_array_elements(d->'vehicles') x;
 insert into public.rosie_demo_service_v1110 select p_plan,x->>'seed_id',x->>'vehicle_id',x->>'account_id',x from jsonb_array_elements(d->'service_scenarios') x;
 insert into public.rosie_demo_photo_v1110 select p_plan,x->>'slot_id',x->>'vehicle_id',x->>'service_id',x from jsonb_array_elements(d->'media_selection') x;
 end if;
 if (select count(*) from public.rosie_demo_location_v1110 where plan_id=p_plan)<>24 or (select count(*) from public.rosie_demo_customer_v1110 where plan_id=p_plan)<>24 or (select count(*) from public.rosie_demo_vehicle_v1110 where plan_id=p_plan)<>30 or (select count(*) from public.rosie_demo_service_v1110 where plan_id=p_plan)<>30 or (select count(*) from public.rosie_demo_photo_v1110 where plan_id=p_plan)<>n then raise exception 'Association readback mismatch'; end if;
 return jsonb_build_object('plan_id',p_plan,'customers',24,'locations',24,'vehicles',30,'service_scenarios',30,'photographs',n,'private_demo_only',true,'storage_reverified_by_rpc',false);
end $$;
revoke all on function public.rosie_demo_associate_v1110(text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.rosie_demo_associate_v1110(text,uuid,text) to service_role;
commit;
