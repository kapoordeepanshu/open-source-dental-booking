-- Demo clinic. All names, addresses and appointments are made up.
-- Skip this file for a real clinic.

update public.clinic_settings set
  name = 'Harbour Lane Dental',
  intro = 'A four-chair practice by the harbour. Check-ups, hygiene and repairs, with evening appointments on Thursdays.',
  email = 'hello@harbourlane.example',
  phone = '020 7946 0182',
  address = '12 Harbour Lane, Bristol BS1 5TY',
  timezone = 'Europe/London',
  currency = 'GBP';
update public.clinic_private_settings set notify_email = 'reception@harbourlane.example';

insert into public.services (id, name, description, duration_minutes, buffer_minutes, price_cents, requires_approval, tooth_area, sort_order) values
  ('10000000-0000-4000-8000-000000000001', 'Check-up', 'Full examination, gum check and X-rays if you need them.', 30, 0, 5500, false, 'all', 1),
  ('10000000-0000-4000-8000-000000000002', 'Scale and polish', 'Removes plaque and staining. Suits most people every six months.', 30, 0, 6800, false, 'all', 2),
  ('10000000-0000-4000-8000-000000000003', 'White filling', 'Repairs one decayed or chipped tooth in a matching colour.', 45, 15, 12000, false, 'single', 3),
  ('10000000-0000-4000-8000-000000000004', 'Teeth whitening', 'In-chair whitening for the teeth you see when you smile.', 60, 15, 32000, false, 'front', 4),
  ('10000000-0000-4000-8000-000000000005', 'Root canal treatment', 'Saves an infected back tooth. We check your notes before confirming.', 90, 15, 48000, true, 'back', 5),
  ('10000000-0000-4000-8000-000000000006', 'Wisdom tooth assessment', 'Examination and X-ray, with a plan for what to do next.', 30, 0, 7500, true, 'wisdom', 6);

insert into public.dentists (id, name, title, bio, sort_order) values
  ('20000000-0000-4000-8000-000000000001', 'Dr Amara Osei', 'Principal dentist', 'Looks after families and nervous patients. Will always explain what comes next before it happens.', 1),
  ('20000000-0000-4000-8000-000000000002', 'Dr Tomasz Wolski', 'Dentist, root canal treatment', 'Spends most of his week saving teeth other people would pull.', 2),
  ('20000000-0000-4000-8000-000000000003', 'Priya Raman', 'Dental hygienist', 'Cleaning, gum care and practical advice on brushing that sticks.', 3);

insert into public.dentist_services (dentist_id, service_id)
select d::uuid, s::uuid from (values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003'),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004'),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000006'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000005'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000006'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004')
) as v(d, s);

-- Monday to Friday with a lunch break, a late Thursday, and Saturday mornings.
insert into public.working_hours (dentist_id, weekday, start_time, end_time)
select d.id, w, '09:00'::time, '13:00'::time from public.dentists d, generate_series(1, 5) w
union all
select d.id, w, '14:00'::time, case when w = 4 then '19:30' else '17:30' end::time from public.dentists d, generate_series(1, 5) w
union all
select d.id, 6, '09:00'::time, '12:00'::time from public.dentists d where d.sort_order in (1, 3);

-- Six weeks of history and the coming fortnight, so the dashboard has something to show.
do $$
declare
  v_names text[] := array['Oliver Grant', 'Mei Lin Chow', 'Fatima Noor', 'Jack Pritchard', 'Sofia Marino', 'Daniel Okafor',
    'Hannah Weiss', 'Luca Bianchi', 'Grace Adeyemi', 'Noah Fletcher', 'Ines Duarte', 'Samir Haddad', 'Ella Thornton',
    'Kofi Mensah', 'Ruby Sinclair', 'Arjun Mehta', 'Clara Jensen', 'Ben Whitlock', 'Yuki Tanaka', 'Leah Morgan'];
  v_tz text := 'Europe/London';
  v_day date;
  v_slot record;
  v_name text;
  v_id uuid;
  n int := 0;
  v_roll int;
begin
  for v_day in select generate_series(date_trunc('week', current_date) - interval '49 days', current_date + 14, '1 day')::date loop
    for v_slot in
      select h.dentist_id, t.start_at, ds.service_id, s.requires_approval
      from public.working_hours h
      cross join lateral generate_series(v_day + h.start_time, v_day + h.end_time - interval '90 minutes', interval '105 minutes') as t(start_at)
      cross join lateral (
        select service_id from public.dentist_services x where x.dentist_id = h.dentist_id
        order by md5(x.service_id::text || t.start_at::text) limit 1
      ) ds
      join public.services s on s.id = ds.service_id
      where h.weekday = extract(dow from v_day)
      order by t.start_at, h.dentist_id
    loop
      n := n + 1;
      v_roll := ('x' || substr(md5('roll' || n), 1, 4))::bit(16)::int % 100;
      continue when v_roll >= 80 - greatest(v_day - current_date, 0) * 3; -- leave gaps, more of them later on
      v_name := v_names[1 + (n * 7) % 20];
      insert into public.appointments (service_id, dentist_id, starts_at, status, source, patient_name, patient_email, patient_phone)
      values (v_slot.service_id, v_slot.dentist_id, v_slot.start_at at time zone v_tz,
        case when v_slot.requires_approval and v_day > current_date and n % 4 = 0 then 'pending' else 'confirmed' end::public.appointment_status,
        case when v_roll < 50 then 'online' else 'staff' end::public.booking_source,
        v_name, lower(replace(v_name, ' ', '.')) || n || '@patients.example', '07700 900' || lpad((n % 1000)::text, 3, '0'))
      returning id into v_id;
      if (v_slot.start_at at time zone v_tz) < now() - interval '2 hours' then
        update public.appointments set status =
          case when v_roll % 12 = 0 then 'no_show' when v_roll % 9 = 0 then 'cancelled' else 'completed' end::public.appointment_status
        where id = v_id;
      elsif v_day = current_date + 1 and v_roll % 2 = 0 then
        update public.appointments set attendance_confirmed_at = now() where id = v_id and status = 'confirmed';
      end if;
    end loop;
  end loop;
end $$;

-- Some of those cancelled times went to someone else.
insert into public.appointments (service_id, dentist_id, starts_at, status, source, patient_name, patient_email)
select a.service_id, a.dentist_id, a.starts_at, 'completed', 'waitlist', (array['Nina Kowalski', 'Peter Lindqvist', 'Zara Hussain', 'Tom Ashworth', 'Carmen Ruiz', 'Dev Patel', 'Rosie Nolan'])[1 + row_number() over () % 7], 'waitlist' || row_number() over () || '@patients.example'
from public.appointments a where a.status = 'cancelled' and a.starts_at < now() and ('x' || substr(md5(a.id::text || 'r'), 1, 2))::bit(8)::int % 3 > 0;
update public.appointments set created_at = starts_at - interval '9 days', scheduled_at = starts_at - interval '9 days' where source <> 'waitlist' and starts_at > now() - interval '60 days';
update public.appointments set created_at = starts_at - interval '2 days', scheduled_at = starts_at - interval '2 days' where source = 'waitlist';

insert into public.waitlist_entries (service_id, dentist_id, patient_name, patient_email, patient_phone, date_from, date_to, part_of_day) values
  ('10000000-0000-4000-8000-000000000001', null, 'Maya Robson', 'maya.robson@patients.example', '07700 900811', current_date, current_date + 10, 'any'),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'Theo Lambert', 'theo.lambert@patients.example', '07700 900812', current_date, current_date + 14, 'morning'),
  ('10000000-0000-4000-8000-000000000003', null, 'Aisha Karim', 'aisha.karim@patients.example', '', current_date + 1, current_date + 7, 'afternoon');

-- The demo has not emailed anyone.
delete from public.email_outbox;
delete from public.appointment_events;
