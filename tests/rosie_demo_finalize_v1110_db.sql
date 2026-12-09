-- Isolated CI fixture; never run against hosted data.
begin;
do $test$
declare t text;
begin
 foreach t in array array['rosie_demo_release_v1110','rosie_demo_location_v1110','rosie_demo_customer_v1110','rosie_demo_vehicle_v1110','rosie_demo_service_v1110','rosie_demo_photo_v1110'] loop
  if not (select relrowsecurity from pg_class where oid=to_regclass('public.'||t)) or has_table_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated','public.'||t,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('service_role','public.'||t,'UPDATE,DELETE,TRUNCATE') then raise exception 'Unsafe privileges %',t; end if;
 end loop;
 if has_function_privilege('anon','public.rosie_demo_associate_v1110(text,uuid,text)','EXECUTE') or has_function_privilege('authenticated','public.rosie_demo_associate_v1110(text,uuid,text)','EXECUTE') then raise exception 'RPC exposed'; end if;
end $test$;
set local role service_role;
with vehicles as (
 select 'RD-V'||lpad(i::text,3,'0') as v,'RD-S'||lpad(i::text,3,'0') as s,
 'RD-C'||lpad((case when i<=12 then (i+1)/2 else i-6 end)::text,3,'0') as c,
 'RD-L'||lpad((case when i<=12 then (i+1)/2 else i-6 end)::text,3,'0') as l,
 'RD-V'||lpad(i::text,3,'0')||case when i>=29 then '__specialty_before__front' else '__garage__front' end as slot,
 lpad(to_hex(i),64,'0') as hash
 from generate_series(1,30) i
), customers as (select distinct c,l from vehicles)
insert into public.rosie_demo_stage_v119(plan_id,actor_id,manifest_sha256,dataset,summary)
select repeat('a',64),'00000000-0000-4000-8000-000000000001',repeat('b',64),
jsonb_build_object('dataset_id','RD-IMG-001-V11.7-DEMO','publication','private_demo_only','synthetic',true,
'accounts',(select jsonb_agg(jsonb_build_object('seed_id',c,'service_location_id',l)) from customers),
'locations',(select jsonb_agg(jsonb_build_object('seed_id',l)) from customers),
'vehicles',(select jsonb_agg(jsonb_build_object('seed_id',v,'account_id',c,'location_id',l)) from vehicles),
'service_scenarios',(select jsonb_agg(jsonb_build_object('seed_id',s,'vehicle_id',v,'account_id',c)) from vehicles),
'slots',(select jsonb_agg(jsonb_build_object('slot_id',slot)) from vehicles),
'media_selection',(select jsonb_agg(jsonb_build_object('slot_id',slot,'vehicle_id',v,'service_id',s,'sha256',hash,'public',false,'synthetic',true,'owner_visual_acceptance',true,'plate_review_required',false,'reference_review_required',false)) from vehicles)),
'{"stage_complete":true,"ready_media":30}';
insert into public.rosie_demo_receipt_v119(plan_id,slot_id,sha256,object_key,byte_length)
select plan_id,m->>'slot_id',m->>'sha256',plan_id||'/'||(m->>'slot_id')||'/'||(m->>'sha256')||'.png',80
from public.rosie_demo_stage_v119 cross join lateral jsonb_array_elements(dataset->'media_selection') m where m->>'slot_id' not like 'RD-V030%';
do $test$
begin
 begin perform public.rosie_demo_associate_v1110(repeat('a',64),'00000000-0000-4000-8000-000000000001',repeat('b',64));
 raise exception 'unexpected admission';
 exception when raise_exception then if sqlerrm <> 'Incomplete or unsafe receipts' then raise; end if; end;
 if (select count(*) from public.rosie_demo_release_v1110)<>0 then raise exception 'Partial import'; end if;
end $test$;
insert into public.rosie_demo_receipt_v119(plan_id,slot_id,sha256,object_key,byte_length)
select plan_id,m->>'slot_id',m->>'sha256',plan_id||'/'||(m->>'slot_id')||'/'||(m->>'sha256')||'.png',80
from public.rosie_demo_stage_v119 cross join lateral jsonb_array_elements(dataset->'media_selection') m where m->>'slot_id' like 'RD-V030%';
do $test$
declare fixtures jsonb; result jsonb; safe jsonb:='{"synthetic":true,"payment_enabled":false,"send_notifications":false,"operational_evidence":false}'; run uuid:='00000000-0000-4000-8000-000000000003';
begin
 fixtures:=jsonb_build_object('synthetic',true,'private_demo_only',true,
 'profiles',(select jsonb_agg(safe) from generate_series(1,30)),
 'history',(select jsonb_agg(safe) from generate_series(1,240)),
 'bookings',(select jsonb_agg(safe) from generate_series(1,90)),
 'scenarios',(select jsonb_agg(safe) from generate_series(1,8)));
 begin perform public.rosie_demo_finalize_v1110(repeat('a',64),'00000000-0000-4000-8000-000000000001',repeat('b',64),run,fixtures);
 raise exception 'unexpected finalize';
 exception when raise_exception then if sqlerrm<>'Fresh storage witness incomplete' then raise; end if; end;
 if (select count(*) from public.rosie_demo_release_v1110)<>0 then raise exception 'Partial finalize'; end if;
 insert into public.rosie_demo_verify_v1110(plan_id,run_id,slot_id,sha256,byte_length)
 select plan_id,run,slot_id,sha256,byte_length from public.rosie_demo_receipt_v119;
 begin perform public.rosie_demo_finalize_v1110(repeat('a',64),'00000000-0000-4000-8000-000000000001',repeat('b',64),run,jsonb_set(fixtures,'{profiles,0,payment_enabled}','true'));
 raise exception 'unexpected unsafe finalize';
 exception when raise_exception then if sqlerrm<>'Unsafe fixture' then raise; end if; end;
 result:=public.rosie_demo_finalize_v1110(repeat('a',64),'00000000-0000-4000-8000-000000000001',repeat('b',64),run,fixtures);
 if result->>'storage_witness_count'<>'30' or result->>'history'<>'240' or (select count(*) from public.rosie_demo_history_v1110)<>1 then raise exception 'Finalization mismatch'; end if;
 if result is distinct from public.rosie_demo_finalize_v1110(repeat('a',64),'00000000-0000-4000-8000-000000000001',repeat('b',64),run,fixtures) then raise exception 'Retry mismatch'; end if;
end $test$;
reset role;
rollback;
