-- Disposable CI PostgreSQL fixture only. No hosted connection.
begin;
do $$
declare t text; r text;
begin
 foreach t in array array['rosie_demo_stage_v119','rosie_demo_receipt_v119'] loop
  if not (select relrowsecurity from pg_class where oid=to_regclass('public.'||t)) then raise exception 'RLS missing: %',t; end if;
  foreach r in array array['anon','authenticated'] loop
   if has_table_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'Unexpected privilege % on %',r,t; end if;
  end loop;
  if not has_table_privilege('service_role','public.'||t,'SELECT') or not has_table_privilege('service_role','public.'||t,'INSERT') then raise exception 'Service access missing'; end if;
  if has_table_privilege('service_role','public.'||t,'UPDATE,DELETE,TRUNCATE') then raise exception 'Unexpected service mutation'; end if;
 end loop;
end $$;
set local role service_role;
insert into public.rosie_demo_stage_v119(plan_id,actor_id,manifest_sha256,dataset,summary)
values(repeat('a',64),'00000000-0000-4000-8000-000000000001',repeat('b',64),'{"dataset_id":"RD-IMG-001-V11.7-DEMO","publication":"private_demo_only"}','{"stage_complete":true}');
insert into public.rosie_demo_receipt_v119(plan_id,slot_id,sha256,object_key,byte_length)
values(repeat('a',64),'RD-V001__garage__front',repeat('c',64),repeat('a',64)||'/RD-V001__garage__front/'||repeat('c',64)||'.png',80);
do $$
begin
 if (select count(*) from public.rosie_demo_receipt_v119)<>1 then raise exception 'Readback mismatch'; end if;
 begin
 insert into public.rosie_demo_receipt_v119(plan_id,slot_id,sha256,object_key,byte_length)
 values(repeat('a',64),'RD-V001__garage__back',repeat('c',64),repeat('a',64)||'/RD-V001__garage__back/'||repeat('c',64)||'.png',80);
 raise exception 'Duplicate digest accepted';
 exception when unique_violation then null; end;
 begin
 insert into public.rosie_demo_receipt_v119(plan_id,slot_id,sha256,object_key,byte_length)
 values(repeat('a',64),'RD-V001__garage__back',repeat('d',64),'wrong-key',80);
 raise exception 'Wrong object key accepted';
 exception when check_violation then null; end;
 begin
 insert into public.rosie_demo_receipt_v119(plan_id,slot_id,sha256,object_key,byte_length)
 values(repeat('e',64),'RD-V001__garage__back',repeat('d',64),repeat('e',64)||'/RD-V001__garage__back/'||repeat('d',64)||'.png',80);
 raise exception 'Orphan receipt accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform 1 from public.rosie_demo_stage_v119; raise exception 'Anon read permitted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$ begin
 begin perform 1 from public.rosie_demo_receipt_v119; raise exception 'Authenticated read permitted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
