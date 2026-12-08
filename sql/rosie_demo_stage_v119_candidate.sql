-- V11.9 CANDIDATE ONLY. Test locally and review grants before applying on hosted production.
-- Storage bucket rosie-demo-private-v119 must be provisioned using the Storage API,
-- public=false, image/png only, 20 MiB max; verify no anon/authenticated object policy admits it.
begin;
create table public.rosie_demo_stage_v119 (
 plan_id text primary key check (plan_id ~ '^[0-9a-f]{64}$'),
 actor_id uuid not null,
 manifest_sha256 text not null check (manifest_sha256 ~ '^[0-9a-f]{64}$'),
 dataset jsonb not null,
 summary jsonb not null,
 created_at timestamptz not null default now(),
 unique (actor_id,manifest_sha256),
 check (dataset->>'dataset_id' = 'RD-IMG-001-V11.7-DEMO'),
 check (dataset->>'publication' = 'private_demo_only'),
 check (summary->>'stage_complete' = 'true')
);
create table public.rosie_demo_receipt_v119 (
 plan_id text not null references public.rosie_demo_stage_v119(plan_id),
 slot_id text not null check(slot_id ~ '^RD-V[0-9]{3}__[a-z_]+__[a-z_]+$'),
 sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
 object_key text not null,
 byte_length integer not null check(byte_length between 57 and 20971520),
 verified_at timestamptz not null default now(),
 primary key(plan_id,slot_id),
 unique(plan_id,sha256),
 unique(object_key),
 check(object_key = plan_id || '/' || slot_id || '/' || sha256 || '.png')
);
alter table public.rosie_demo_stage_v119 enable row level security;
alter table public.rosie_demo_receipt_v119 enable row level security;
revoke all on public.rosie_demo_stage_v119,public.rosie_demo_receipt_v119 from public,anon,authenticated,service_role;
grant select,insert on public.rosie_demo_stage_v119,public.rosie_demo_receipt_v119 to service_role;
do $verify$
declare t text;
begin
 foreach t in array array['rosie_demo_stage_v119','rosie_demo_receipt_v119'] loop
  if not (select relrowsecurity from pg_class where oid=to_regclass('public.'||t))
     or has_table_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
     or has_table_privilege('authenticated','public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
     or has_table_privilege('service_role','public.'||t,'UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
     or not has_table_privilege('service_role','public.'||t,'SELECT')
     or not has_table_privilege('service_role','public.'||t,'INSERT') then
     raise exception 'Unexpected staging privilege configuration: %',t;
  end if;
 end loop;
end $verify$;
commit;
