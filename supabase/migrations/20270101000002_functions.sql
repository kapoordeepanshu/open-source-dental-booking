-- Booking rules. Errors use short codes (for example slot_taken) that the app
-- turns into readable messages.

create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff_members where user_id = (select auth.uid()));
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff_members
    where user_id = (select auth.uid()) and role = 'admin'
  );
$$;

-- Everything that takes or moves a slot waits for this lock, so two requests
-- are handled one after the other instead of deadlocking on the constraint.
create function private.lock_schedule() returns void
language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(727201);
$$;

---------------------------------------------------------------- free slots

create function public.available_slots(
  p_service_id uuid,
  p_dentist_id uuid,
  p_from date,
  p_to date,
  p_ignore_appointment uuid default null,
  p_notice_minutes int default null
) returns table (dentist_id uuid, starts_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with cfg as (select * from public.clinic_settings),
  svc as (
    select make_interval(mins => s.duration_minutes) as duration,
           make_interval(mins => s.duration_minutes + s.buffer_minutes) as occupied
    from public.services s
    where s.id = p_service_id and s.active
  ),
  shifts as (
    select d.id as dentist_id,
           (day.d::date + h.start_time) at time zone cfg.timezone as opens,
           (day.d::date + h.end_time) at time zone cfg.timezone as closes
    from cfg
    cross join generate_series(p_from::timestamp, least(p_to, p_from + 62)::timestamp, interval '1 day') as day(d)
    join public.working_hours h on h.weekday = extract(dow from day.d)::int
    join public.dentists d on d.id = h.dentist_id and d.active
    join public.dentist_services ds on ds.dentist_id = d.id and ds.service_id = p_service_id
    where p_dentist_id is null or d.id = p_dentist_id
  ),
  candidates as (
    select distinct sh.dentist_id, slot.t as starts_at,
           slot.t + svc.duration as ends_at,
           slot.t + svc.occupied as busy_until
    from shifts sh
    cross join cfg
    cross join svc
    cross join lateral generate_series(
      sh.opens, sh.closes - svc.duration, make_interval(mins => cfg.slot_step_minutes)
    ) as slot(t)
  )
  select c.dentist_id, c.starts_at
  from candidates c cross join cfg
  where c.starts_at >= now() + make_interval(mins => coalesce(p_notice_minutes, cfg.min_notice_minutes))
    and c.starts_at <= now() + make_interval(days => cfg.max_advance_days)
    and not exists (
      select 1 from public.appointments a
      where a.dentist_id = c.dentist_id
        and a.status not in ('cancelled', 'declined')
        and a.id is distinct from p_ignore_appointment
        and a.busy && tstzrange(c.starts_at, c.busy_until)
    )
    and not exists (
      select 1 from public.time_off t
      where (t.dentist_id is null or t.dentist_id = c.dentist_id)
        and tstzrange(t.starts_at, t.ends_at) && tstzrange(c.starts_at, c.ends_at)
    )
  order by c.starts_at, c.dentist_id;
$$;

---------------------------------------------------------------- appointment triggers

create function private.appointment_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_service public.services;
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if old.status in ('cancelled', 'declined') then
      raise exception 'appointment_closed';
    end if;
    if not (
      (old.status = 'pending' and new.status in ('confirmed', 'declined', 'cancelled'))
      or (old.status = 'confirmed' and new.status in ('pending', 'completed', 'no_show', 'cancelled'))
      or (old.status in ('completed', 'no_show') and new.status in ('confirmed', 'completed', 'no_show'))
    ) then
      raise exception 'invalid_status_change';
    end if;
  end if;
  if new.status in ('completed', 'no_show') and new.starts_at > now() then
    raise exception 'appointment_not_started';
  end if;

  if tg_op = 'INSERT'
     or new.starts_at is distinct from old.starts_at
     or new.dentist_id is distinct from old.dentist_id
     or new.service_id is distinct from old.service_id then
    if tg_op = 'UPDATE' and old.status not in ('pending', 'confirmed') then
      raise exception 'appointment_closed';
    end if;
    perform private.lock_schedule();
    select * into v_service from public.services where id = new.service_id;
    new.ends_at := new.starts_at + make_interval(mins => v_service.duration_minutes);
    new.busy := tstzrange(new.starts_at, new.ends_at + make_interval(mins => v_service.buffer_minutes));
    new.scheduled_at := now();
    new.reminder_queued_at := null;
    new.attendance_confirmed_at := null;
  end if;
  return new;
end;
$$;

create trigger appointment_before_write before insert or update on public.appointments
  for each row execute function private.appointment_before_write();

create function private.appointment_payload(a public.appointments) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'patient_name', a.patient_name,
    'service', s.name,
    'dentist', d.name,
    'starts_at', a.starts_at,
    'ends_at', a.ends_at,
    'status', a.status
  )
  from public.services s, public.dentists d
  where s.id = a.service_id and d.id = a.dentist_id;
$$;

create function private.queue_appointment_email(a public.appointments, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_to text := a.patient_email;
begin
  if p_kind like 'staff_%' then
    select nullif(notify_email, '') into v_to from public.clinic_private_settings;
  end if;
  if v_to is null then return; end if;
  insert into public.email_outbox (kind, to_email, appointment_id, payload)
  values (p_kind, v_to, a.id, private.appointment_payload(a));
end;
$$;

-- Offers a freed slot to matching people on the waitlist, oldest first.
create function private.offer_freed_slot(p_dentist uuid, p_range tstzrange, p_skip_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_cfg public.clinic_settings;
  v_day date;
  v_entry record;
  v_start timestamptz;
  v_offer uuid;
begin
  select * into v_cfg from public.clinic_settings;
  v_day := (lower(p_range) at time zone v_cfg.timezone)::date;
  for v_entry in
    select w.*, s.name as service_name, s.duration_minutes
    from public.waitlist_entries w
    join public.services s on s.id = w.service_id and s.active
    join public.dentist_services ds on ds.service_id = w.service_id and ds.dentist_id = p_dentist
    where w.status = 'waiting'
      and v_day between w.date_from and w.date_to
      and (w.dentist_id is null or w.dentist_id = p_dentist)
      and lower(w.patient_email) is distinct from lower(p_skip_email)
    order by w.created_at
    limit 20
  loop
    select a.starts_at into v_start
    from public.available_slots(v_entry.service_id, p_dentist, v_day, v_day, null, v_cfg.waitlist_notice_minutes) a
    where tstzrange(a.starts_at, a.starts_at + make_interval(mins => v_entry.duration_minutes)) && p_range
      and case v_entry.part_of_day
            when 'morning' then extract(hour from a.starts_at at time zone v_cfg.timezone) < 12
            when 'afternoon' then extract(hour from a.starts_at at time zone v_cfg.timezone) >= 12
            else true
          end
    order by (a.starts_at < lower(p_range)), a.starts_at
    limit 1;
    continue when v_start is null;

    v_offer := null;
    insert into public.slot_offers (waitlist_entry_id, dentist_id, starts_at)
    values (v_entry.id, p_dentist, v_start)
    on conflict do nothing
    returning id into v_offer;
    if v_offer is null then
      -- The same slot was offered before, taken and freed again.
      select id into v_offer from public.slot_offers
      where waitlist_entry_id = v_entry.id and dentist_id = p_dentist and starts_at = v_start;
    end if;

    insert into public.email_outbox (kind, to_email, payload)
    select 'waitlist_offer', v_entry.patient_email, jsonb_build_object(
      'offer_id', v_offer,
      'waitlist_entry_id', v_entry.id,
      'patient_name', v_entry.patient_name,
      'service', v_entry.service_name,
      'dentist', d.name,
      'starts_at', v_start,
      'ends_at', v_start + make_interval(mins => v_entry.duration_minutes)
    ) from public.dentists d where d.id = p_dentist;
  end loop;
end;
$$;

create function private.appointment_after_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_actor text := case
    when auth.uid() is not null then 'staff'
    else coalesce(nullif(current_setting('app.actor', true), ''), 'system')
  end;
  v_event text;
  v_moved boolean := false;
begin
  if tg_op = 'INSERT' then
    v_event := case when new.status = 'pending' then 'requested' else 'booked' end;
    perform private.queue_appointment_email(new,
      case when new.status = 'pending' then 'booking_requested' else 'booking_confirmed' end);
    if new.source <> 'staff' then
      perform private.queue_appointment_email(new, 'staff_new_booking');
    end if;
  else
    v_moved := new.starts_at is distinct from old.starts_at or new.dentist_id is distinct from old.dentist_id;
    if v_moved then
      v_event := 'rescheduled';
      perform private.queue_appointment_email(new, 'booking_rescheduled');
      if v_actor = 'patient' then
        perform private.queue_appointment_email(new, 'staff_rescheduled');
      end if;
    elsif new.status is distinct from old.status then
      v_event := new.status::text;
      if new.status = 'confirmed' and old.status = 'pending' then
        perform private.queue_appointment_email(new, 'booking_confirmed');
      elsif new.status = 'declined' then
        perform private.queue_appointment_email(new, 'booking_declined');
      elsif new.status = 'cancelled' then
        perform private.queue_appointment_email(new, 'booking_cancelled');
        if v_actor = 'patient' then
          perform private.queue_appointment_email(new, 'staff_cancelled');
        end if;
      end if;
    elsif new.attendance_confirmed_at is not null and old.attendance_confirmed_at is null then
      v_event := 'attendance_confirmed';
    end if;

    if old.status in ('pending', 'confirmed') and old.starts_at > now()
       and (v_moved or new.status in ('cancelled', 'declined')) then
      perform private.offer_freed_slot(old.dentist_id, old.busy, old.patient_email);
    end if;
  end if;

  if v_event is not null then
    insert into public.appointment_events (appointment_id, actor, actor_user, event, detail)
    values (new.id, v_actor, auth.uid(), v_event,
      case when v_moved then jsonb_build_object('from', old.starts_at, 'to', new.starts_at) else '{}'::jsonb end);
  end if;
  return null;
end;
$$;

create trigger appointment_after_write after insert or update on public.appointments
  for each row execute function private.appointment_after_write();

---------------------------------------------------------------- patient actions
-- Called only by the server with the secret key, after it has checked the
-- signed link. Browsers cannot reach these functions.

create function public.book_appointment(
  p_service_id uuid,
  p_dentist_id uuid, -- null means any dentist who is free
  p_starts_at timestamptz,
  p_name text,
  p_email text,
  p_phone text,
  p_note text,
  p_request_id uuid,
  p_source public.booking_source default 'online',
  p_notice_minutes int default null
) returns public.appointments
language plpgsql security definer set search_path = '' as $$
declare
  v_cfg public.clinic_settings;
  v_service public.services;
  v_result public.appointments;
  v_day date;
  v_dentist uuid;
  v_constraint text;
begin
  perform set_config('app.actor', 'patient', true);
  perform private.lock_schedule();

  select * into v_result from public.appointments where request_id = p_request_id;
  if found then
    if lower(v_result.patient_email) <> lower(p_email) then
      raise exception 'request_reused';
    end if;
    return v_result;
  end if;

  select * into v_cfg from public.clinic_settings;
  select * into v_service from public.services where id = p_service_id and active;
  if not found then raise exception 'service_unavailable'; end if;

  if (select count(*) from public.appointments
      where lower(patient_email) = lower(p_email)
        and status in ('pending', 'confirmed') and starts_at > now()) >= v_cfg.max_upcoming_per_email then
    raise exception 'too_many_bookings';
  end if;

  v_day := (p_starts_at at time zone v_cfg.timezone)::date;
  for v_dentist in
    select a.dentist_id
    from public.available_slots(p_service_id, p_dentist_id, v_day, v_day, null, p_notice_minutes) a
    where a.starts_at = p_starts_at
    -- With no preference, share the work: pick whoever has the lightest day.
    order by (
      select count(*) from public.appointments x
      where x.dentist_id = a.dentist_id and x.status not in ('cancelled', 'declined')
        and (x.starts_at at time zone v_cfg.timezone)::date = v_day
    ), a.dentist_id
  loop
    begin
      insert into public.appointments
        (service_id, dentist_id, starts_at, status, source, patient_name, patient_email, patient_phone, patient_note, request_id)
      values
        (p_service_id, v_dentist, p_starts_at,
         case when v_service.requires_approval then 'pending' else 'confirmed' end::public.appointment_status,
         p_source, btrim(p_name), btrim(p_email), btrim(p_phone), btrim(p_note), p_request_id)
      returning * into v_result;
      return v_result;
    exception when exclusion_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'appointments_no_duplicate_patient' then
        raise exception 'duplicate_booking';
      end if;
      -- Another booking won this dentist; try the next one.
    end;
  end loop;
  raise exception 'slot_taken';
end;
$$;

create function public.reschedule_appointment(
  p_appointment_id uuid,
  p_dentist_id uuid, -- null keeps the current dentist
  p_starts_at timestamptz
) returns public.appointments
language plpgsql security definer set search_path = '' as $$
declare
  v_cfg public.clinic_settings;
  v_appt public.appointments;
  v_day date;
  v_dentist uuid;
  v_constraint text;
begin
  perform set_config('app.actor', 'patient', true);
  perform private.lock_schedule();
  select * into v_cfg from public.clinic_settings;
  select * into v_appt from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_appt.status not in ('pending', 'confirmed') then raise exception 'appointment_closed'; end if;
  if v_appt.starts_at < now() + make_interval(hours => v_cfg.cancel_cutoff_hours) then
    raise exception 'too_late';
  end if;
  v_dentist := coalesce(p_dentist_id, v_appt.dentist_id);
  if v_appt.starts_at = p_starts_at and v_appt.dentist_id = v_dentist then
    return v_appt;
  end if;
  v_day := (p_starts_at at time zone v_cfg.timezone)::date;
  if not exists (
    select 1 from public.available_slots(v_appt.service_id, v_dentist, v_day, v_day, v_appt.id) a
    where a.starts_at = p_starts_at
  ) then
    raise exception 'slot_taken';
  end if;
  begin
    update public.appointments a set
      starts_at = p_starts_at,
      dentist_id = v_dentist,
      status = case when s.requires_approval then 'pending' else a.status end::public.appointment_status
    from public.services s
    where a.id = v_appt.id and s.id = a.service_id
    returning a.* into v_appt;
  exception when exclusion_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'appointments_no_duplicate_patient' then
      raise exception 'duplicate_booking';
    end if;
    raise exception 'slot_taken';
  end;
  return v_appt;
end;
$$;

create function public.cancel_appointment(p_appointment_id uuid) returns public.appointments
language plpgsql security definer set search_path = '' as $$
declare
  v_cfg public.clinic_settings;
  v_appt public.appointments;
begin
  perform set_config('app.actor', 'patient', true);
  select * into v_cfg from public.clinic_settings;
  select * into v_appt from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_appt.status = 'cancelled' then return v_appt; end if;
  if v_appt.status not in ('pending', 'confirmed') then raise exception 'appointment_closed'; end if;
  if v_appt.starts_at < now() + make_interval(hours => v_cfg.cancel_cutoff_hours) then
    raise exception 'too_late';
  end if;
  update public.appointments set status = 'cancelled' where id = v_appt.id returning * into v_appt;
  return v_appt;
end;
$$;

create function public.confirm_attendance(p_appointment_id uuid) returns public.appointments
language plpgsql security definer set search_path = '' as $$
declare
  v_appt public.appointments;
begin
  perform set_config('app.actor', 'patient', true);
  select * into v_appt from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_appt.status <> 'confirmed' or v_appt.starts_at < now() then raise exception 'appointment_closed'; end if;
  if v_appt.attendance_confirmed_at is null then
    update public.appointments set attendance_confirmed_at = now() where id = v_appt.id returning * into v_appt;
  end if;
  return v_appt;
end;
$$;

create function public.join_waitlist(
  p_service_id uuid, p_dentist_id uuid, p_name text, p_email text, p_phone text,
  p_date_from date, p_date_to date, p_part_of_day public.day_part
) returns public.waitlist_entries
language plpgsql security definer set search_path = '' as $$
declare
  v_entry public.waitlist_entries;
begin
  if not exists (select 1 from public.services where id = p_service_id and active) then
    raise exception 'service_unavailable';
  end if;
  insert into public.waitlist_entries
    (service_id, dentist_id, patient_name, patient_email, patient_phone, date_from, date_to, part_of_day)
  values (p_service_id, p_dentist_id, btrim(p_name), btrim(p_email), btrim(p_phone), p_date_from, p_date_to, p_part_of_day)
  -- Joining again updates the dates instead of adding a second entry.
  on conflict (lower(patient_email), lower(patient_name), service_id) where status = 'waiting'
  do update set dentist_id = excluded.dentist_id, patient_phone = excluded.patient_phone,
    date_from = excluded.date_from, date_to = excluded.date_to, part_of_day = excluded.part_of_day
  returning * into v_entry;

  insert into public.email_outbox (kind, to_email, payload)
  select 'waitlist_joined', v_entry.patient_email, jsonb_build_object(
    'waitlist_entry_id', v_entry.id, 'patient_name', v_entry.patient_name, 'service', s.name,
    'date_from', v_entry.date_from, 'date_to', v_entry.date_to)
  from public.services s where s.id = v_entry.service_id;
  return v_entry;
end;
$$;

create function public.leave_waitlist(p_entry_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.waitlist_entries set status = 'removed' where id = p_entry_id and status = 'waiting';
$$;

-- The first person to claim gets the slot; everyone else gets slot_taken and
-- keeps their place on the waitlist.
create function public.claim_offer(p_offer_id uuid) returns public.appointments
language plpgsql security definer set search_path = '' as $$
declare
  v_offer public.slot_offers;
  v_entry public.waitlist_entries;
  v_appt public.appointments;
begin
  perform private.lock_schedule();
  select * into v_offer from public.slot_offers where id = p_offer_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_offer.appointment_id is not null then
    select * into v_appt from public.appointments where id = v_offer.appointment_id;
    return v_appt;
  end if;
  select * into v_entry from public.waitlist_entries where id = v_offer.waitlist_entry_id for update;
  if v_entry.status <> 'waiting' then raise exception 'not_waiting'; end if;

  v_appt := public.book_appointment(
    v_entry.service_id, v_offer.dentist_id, v_offer.starts_at,
    v_entry.patient_name, v_entry.patient_email, v_entry.patient_phone, '',
    v_offer.id, 'waitlist',
    (select waitlist_notice_minutes from public.clinic_settings));

  update public.slot_offers set appointment_id = v_appt.id, claimed_at = now() where id = v_offer.id;
  update public.waitlist_entries set status = 'booked' where id = v_entry.id;
  return v_appt;
end;
$$;

---------------------------------------------------------------- background work

create function public.claim_emails(p_limit int default 20) returns setof public.email_outbox
language sql volatile security definer set search_path = '' as $$
  update public.email_outbox o
  set status = 'sending', attempts = o.attempts + 1, locked_at = now()
  where o.id in (
    select id from public.email_outbox
    where (status = 'queued' and next_attempt_at <= now())
       or (status = 'sending' and locked_at < now() - interval '5 minutes')
    order by created_at
    limit p_limit
    for update skip locked
  )
  returning o.*;
$$;

-- Safe to run as often as you like: each step only touches what is due.
create function public.run_maintenance() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_cfg public.clinic_settings;
  v_appt public.appointments;
  v_reminders int := 0;
  v_expired int;
  v_waitlist int;
begin
  perform set_config('app.actor', 'system', true);
  select * into v_cfg from public.clinic_settings;

  for v_appt in
    update public.appointments set reminder_queued_at = now()
    where status = 'confirmed' and reminder_queued_at is null and patient_email is not null
      and starts_at > now()
      and starts_at <= now() + make_interval(hours => v_cfg.reminder_hours)
      -- Someone who booked inside the reminder window has just had a confirmation.
      and scheduled_at < starts_at - make_interval(hours => v_cfg.reminder_hours)
    returning *
  loop
    perform private.queue_appointment_email(v_appt, 'booking_reminder');
    v_reminders := v_reminders + 1;
  end loop;

  -- Requests nobody answered before their time came.
  update public.appointments set status = 'declined' where status = 'pending' and starts_at <= now();
  get diagnostics v_expired = row_count;

  update public.waitlist_entries set status = 'expired'
  where status = 'waiting' and date_to < (now() at time zone v_cfg.timezone)::date;
  get diagnostics v_waitlist = row_count;

  delete from private.rate_limits where window_start < now() - interval '1 day';
  return jsonb_build_object('reminders', v_reminders, 'expired_requests', v_expired, 'expired_waitlist', v_waitlist);
end;
$$;

create function public.hit_rate_limit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_hits int;
begin
  insert into private.rate_limits as r (key, window_start)
  values (p_key, to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds))
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  return v_hits <= p_max;
end;
$$;

---------------------------------------------------------------- staff actions
-- These run with the caller's own rights, so row-level security still applies.

create function public.set_working_hours(p_dentist_id uuid, p_hours jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'not_allowed'; end if;
  delete from public.working_hours where dentist_id = p_dentist_id;
  insert into public.working_hours (dentist_id, weekday, start_time, end_time)
  select p_dentist_id, h.weekday, h.start_time, h.end_time
  from jsonb_to_recordset(p_hours) as h(weekday int, start_time time, end_time time);
end;
$$;

create function public.set_dentist_services(p_dentist_id uuid, p_service_ids uuid[]) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'not_allowed'; end if;
  delete from public.dentist_services where dentist_id = p_dentist_id;
  insert into public.dentist_services (dentist_id, service_id)
  select p_dentist_id, unnest(p_service_ids);
end;
$$;

create function public.clinic_report(p_from date, p_to date) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_tz text;
  v_result jsonb;
begin
  if not private.is_staff() then raise exception 'not_allowed'; end if;
  select timezone into v_tz from public.clinic_settings;
  with a as (
    select x.*, date_trunc('week', x.starts_at at time zone v_tz)::date as week,
      (x.status in ('cancelled', 'declined') and exists (
        select 1 from public.appointments y
        where y.dentist_id = x.dentist_id and y.id <> x.id
          and y.status not in ('cancelled', 'declined') and y.busy && x.busy
          and y.scheduled_at > x.created_at
      )) as refilled
    from public.appointments x
    where (x.starts_at at time zone v_tz)::date between p_from and p_to
  ), counts as (
    select
      count(*) as total,
      count(*) filter (where status = 'completed') as completed,
      count(*) filter (where status = 'no_show') as no_show,
      count(*) filter (where status = 'cancelled') as cancelled,
      count(*) filter (where status = 'cancelled' and refilled) as refilled,
      count(*) filter (where source = 'waitlist' and status not in ('cancelled', 'declined')) as from_waitlist
    from a
  ), weeks as (
    select w::date as week,
      count(a.id) filter (where a.status in ('completed', 'confirmed', 'pending')) as kept,
      count(a.id) filter (where a.status = 'no_show') as no_show,
      count(a.id) filter (where a.status = 'cancelled' and not a.refilled) as cancelled,
      count(a.id) filter (where a.status = 'cancelled' and a.refilled) as refilled
    from generate_series(date_trunc('week', p_from::timestamp), p_to::timestamp, interval '1 week') w
    left join a on a.week = w::date
    group by w order by w
  ), people as (
    select d.name, count(*) as total,
      count(*) filter (where a.status = 'completed') as completed,
      count(*) filter (where a.status = 'no_show') as no_show,
      count(*) filter (where a.status = 'cancelled') as cancelled
    from a join public.dentists d on d.id = a.dentist_id
    group by d.id, d.name, d.sort_order order by d.sort_order, d.name
  )
  select to_jsonb(counts) || jsonb_build_object(
    'weeks', (select coalesce(jsonb_agg(to_jsonb(weeks)), '[]') from weeks),
    'dentists', (select coalesce(jsonb_agg(to_jsonb(people)), '[]') from people)
  ) into v_result from counts;
  return v_result;
end;
$$;

---------------------------------------------------------------- guards

create function private.check_settings() returns trigger
language plpgsql set search_path = '' as $$
begin
  begin
    perform now() at time zone new.timezone;
  exception when others then
    raise exception 'invalid_timezone';
  end;
  new.updated_at := now();
  return new;
end;
$$;
create trigger check_settings before insert or update on public.clinic_settings
  for each row execute function private.check_settings();

-- Nobody can lock the clinic out of its own dashboard.
create function private.keep_one_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin') then
    perform pg_advisory_xact_lock(727202);
    if not exists (select 1 from public.staff_members where role = 'admin' and user_id <> old.user_id) then
      raise exception 'last_admin';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
create trigger keep_one_admin before update or delete on public.staff_members
  for each row execute function private.keep_one_admin();

---------------------------------------------------------------- views
-- security_invoker makes a view obey the row-level security of whoever reads it.

create view public.appointment_details with (security_invoker = true) as
select a.id, a.service_id, a.dentist_id, a.starts_at, a.ends_at, a.status, a.source,
  a.patient_name, a.patient_email, a.patient_phone, a.patient_note, a.staff_note,
  a.attendance_confirmed_at, a.reminder_queued_at, a.created_at,
  s.name as service_name, s.duration_minutes, s.tooth_area, s.requires_approval,
  d.name as dentist_name
from public.appointments a
join public.services s on s.id = a.service_id
join public.dentists d on d.id = a.dentist_id;

create view public.waitlist_details with (security_invoker = true) as
select w.*, s.name as service_name, d.name as dentist_name,
  (select count(*) from public.slot_offers o where o.waitlist_entry_id = w.id) as offers
from public.waitlist_entries w
join public.services s on s.id = w.service_id
left join public.dentists d on d.id = w.dentist_id;

---------------------------------------------------------------- free slots for the app
-- One JSON value instead of rows, so the API's row limit can never cut a busy
-- week short.
create function public.free_slots(
  p_service_id uuid, p_dentist_id uuid, p_from date, p_to date,
  p_ignore_appointment uuid default null, p_notice_minutes int default null
) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('dentist_id', s.dentist_id, 'starts_at', s.starts_at)), '[]')
  from public.available_slots(p_service_id, p_dentist_id, p_from, p_to, p_ignore_appointment, p_notice_minutes) s;
$$;
