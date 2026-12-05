-- Additive candidate; apply only after isolated acceptance.
begin;
create unique index if not exists rosie943_maintenance_ack_uq
 on public.booking_events(booking_id,(payload->>'choice_revision'))
 where event_type='private_handover_maintenance_ack_943';
create or replace function public.rosie943_maintenance_followup(
 p_booking uuid,p_action text,p_expected_choice uuid,p_actor text
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
 report public.booking_events%rowtype; choice public.booking_events%rowtype; receipt uuid;
begin
 if p_booking is null or coalesce(p_action,'') not in ('read','ack') then
   return jsonb_build_object('state','invalid'); end if;
 perform pg_advisory_xact_lock(hashtextextended('rosie942:'||p_booking::text,0));
 perform 1 from public.bookings where id=p_booking and progress_enabled=true and progress_token is not null for update;
 if not found then return jsonb_build_object('state','unavailable'); end if;
 select * into report from public.booking_events where booking_id=p_booking
   and event_type='private_handover_report_938' order by created_at desc,id desc limit 1;
 if report.id is null or report.payload->>'withdrawn'='true' then return jsonb_build_object('state','unavailable'); end if;
 select * into choice from public.booking_events where booking_id=p_booking
   and event_type='private_handover_choices_938' order by created_at desc,id desc limit 1;
 if choice.id is null or choice.payload->>'report' is distinct from report.id::text
   or choice.payload->'maintenance' is distinct from 'true'::jsonb then
   return jsonb_build_object('state','not_requested'); end if;
 if p_action='ack' and (p_expected_choice is distinct from choice.id or nullif(btrim(p_actor),'') is null) then
   return jsonb_build_object('state','stale_choice'); end if;
 select id into receipt from public.booking_events where booking_id=p_booking
   and event_type='private_handover_maintenance_ack_943' and payload->>'choice_revision'=choice.id::text limit 1;
 if p_action='ack' and receipt is null then
   insert into public.booking_events(booking_id,event_type,actor_name,event_note,payload,details,created_at)
   values(p_booking,'private_handover_maintenance_ack_943',left(p_actor,180),'Staff reviewed maintenance request; no contact sent',
    jsonb_build_object('report_revision',report.id,'choice_revision',choice.id,'contact_sent',false),
    jsonb_build_object('report_revision',report.id,'choice_revision',choice.id,'contact_sent',false),clock_timestamp()) returning id into receipt;
 end if;
 return jsonb_build_object('state',case when receipt is null then 'requested' else 'reviewed' end,'choiceRevision',choice.id,'receipt',receipt);
end;
$$;
revoke all on function public.rosie943_maintenance_followup(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.rosie943_maintenance_followup(uuid,text,uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
