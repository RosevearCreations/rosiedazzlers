-- Build 942 candidate. Test on disposable Supabase before hosted application.
begin;
create unique index if not exists rosie942_handover_operation_uq
 on public.booking_events(booking_id,(payload->>'request_id'))
 where event_type in ('private_handover_report_938','private_handover_choices_938')
   and payload->>'request_id' is not null;
create or replace function public.rosie942_save_handover(
 p_booking uuid,p_type text,p_expected_report uuid,p_expected_choice uuid,
 p_request uuid,p_payload jsonb,p_actor text,p_token text
) returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
 report_id uuid; report_payload jsonb; choice_id uuid; prior public.booking_events%rowtype;
 saved_id uuid; canonical jsonb;
begin
 if p_booking is null or p_request is null or jsonb_typeof(p_payload) is distinct from 'object'
  or coalesce(p_type,'') not in ('private_handover_report_938','private_handover_choices_938')
  or p_payload ? 'request_id' or p_payload ? 'expected_report' or p_payload ? 'expected_choice'
 then return jsonb_build_object('state','invalid'); end if;
 perform pg_advisory_xact_lock(hashtextextended('rosie942:'||p_booking::text,0));
 -- Lock the current private link row while accepting customer choices.
 if p_type='private_handover_choices_938' then
  perform 1 from public.bookings where id=p_booking and progress_enabled=true and progress_token::text=p_token for update;
  if not found then return jsonb_build_object('state','unavailable'); end if;
  if p_expected_report is null or p_payload->>'report' is distinct from p_expected_report::text
    or jsonb_typeof(p_payload->'viewPhotos') is distinct from 'boolean'
    or jsonb_typeof(p_payload->'maintenance') is distinct from 'boolean'
    or jsonb_typeof(p_payload->'reminders') is distinct from 'boolean'
    or jsonb_typeof(p_payload->'promotionContact') is distinct from 'boolean'
    or (p_payload - array['report','viewPhotos','maintenance','reminders','promotionContact']) <> '{}'::jsonb
  then return jsonb_build_object('state','invalid'); end if;
 else
  if p_token is not null or p_expected_choice is not null or
    not coalesce((p_payload='{"withdrawn":true}'::jsonb) or
    (case when jsonb_typeof(p_payload->'views')='array' then jsonb_array_length(p_payload->'views')=3 else false end and (p_payload-'views')='{}'::jsonb),false)
  then return jsonb_build_object('state','invalid'); end if;
 end if;
 canonical := p_payload||jsonb_build_object('request_id',p_request,'expected_report',p_expected_report,'expected_choice',p_expected_choice);
 select * into prior from public.booking_events where booking_id=p_booking
  and event_type in ('private_handover_report_938','private_handover_choices_938')
  and payload->>'request_id'=p_request::text limit 1;
 if found then
  if prior.event_type=p_type and prior.payload=canonical then return jsonb_build_object('state','replayed','id',prior.id); end if;
  return jsonb_build_object('state','request_conflict');
 end if;
 select id,payload into report_id,report_payload from public.booking_events where booking_id=p_booking
  and event_type='private_handover_report_938' order by created_at desc,id desc limit 1;
 if report_id is distinct from p_expected_report then return jsonb_build_object('state','stale_report'); end if;
 if p_type='private_handover_choices_938' then
  if report_id is null or report_payload->>'withdrawn'='true' then return jsonb_build_object('state','stale_report'); end if;
  select id into choice_id from public.booking_events where booking_id=p_booking
   and event_type='private_handover_choices_938' and payload->>'report'=report_id::text
   order by created_at desc,id desc limit 1;
  if choice_id is distinct from p_expected_choice then return jsonb_build_object('state','stale_choices'); end if;
 end if;
 insert into public.booking_events(booking_id,event_type,actor_name,event_note,payload,details,created_at)
  values(p_booking,p_type,left(p_actor,180),'Revision-checked private handover',canonical,canonical,clock_timestamp()) returning id into saved_id;
 return jsonb_build_object('state','saved','id',saved_id);
exception when unique_violation then return jsonb_build_object('state','request_conflict');
end;
$$;
revoke all on function public.rosie942_save_handover(uuid,text,uuid,uuid,uuid,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.rosie942_save_handover(uuid,text,uuid,uuid,uuid,jsonb,text,text) to service_role;
notify pgrst,'reload schema';
commit;
