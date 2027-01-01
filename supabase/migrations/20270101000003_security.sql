-- Row-level security and grants.
--
-- Visitors (anon)          read the public catalogue: clinic, services, dentists.
-- Signed in, not staff     exactly the same as a visitor.
-- Staff                    run appointments, waitlist and days off.
-- Admin                    also services, dentists, hours, settings and team.
-- Server (service_role)    patient bookings, after checking the signed link.

-- Start from nothing, whatever default privileges the project has.
revoke all on all tables in schema public from anon, authenticated, service_role;
revoke all on all functions in schema public from public, anon, authenticated, service_role;
revoke all on all functions in schema private from public;
revoke all on schema private from public;

alter table public.clinic_settings enable row level security;
alter table public.clinic_private_settings enable row level security;
alter table public.staff_members enable row level security;
alter table public.services enable row level security;
alter table public.dentists enable row level security;
alter table public.dentist_services enable row level security;
alter table public.working_hours enable row level security;
alter table public.time_off enable row level security;
alter table public.waitlist_entries enable row level security;
alter table public.appointments enable row level security;
alter table public.slot_offers enable row level security;
alter table public.appointment_events enable row level security;
alter table public.email_outbox enable row level security;
alter table private.rate_limits enable row level security;

grant usage on schema private to authenticated;
grant execute on function private.is_staff(), private.is_admin() to authenticated;

-- Server
grant select, insert, update, delete on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Public catalogue
grant select on public.clinic_settings, public.services, public.dentists, public.dentist_services
  to anon, authenticated;
create policy "anyone reads the clinic" on public.clinic_settings for select to anon, authenticated using (true);
create policy "anyone reads active services" on public.services for select to anon, authenticated using (active);
create policy "anyone reads active dentists" on public.dentists for select to anon, authenticated using (active);
create policy "anyone reads who offers what" on public.dentist_services for select to anon, authenticated using (true);

-- Staff: read
grant select on public.clinic_private_settings, public.staff_members, public.working_hours, public.time_off,
  public.waitlist_entries, public.appointments, public.slot_offers, public.appointment_events, public.email_outbox,
  public.appointment_details, public.waitlist_details
  to authenticated;
create policy "staff read services" on public.services for select to authenticated using ((select private.is_staff()));
create policy "staff read dentists" on public.dentists for select to authenticated using ((select private.is_staff()));
create policy "staff read private settings" on public.clinic_private_settings for select to authenticated using ((select private.is_staff()));
create policy "staff read team" on public.staff_members for select to authenticated using ((select private.is_staff()));
create policy "staff read hours" on public.working_hours for select to authenticated using ((select private.is_staff()));
create policy "staff read days off" on public.time_off for select to authenticated using ((select private.is_staff()));
create policy "staff read waitlist" on public.waitlist_entries for select to authenticated using ((select private.is_staff()));
create policy "staff read appointments" on public.appointments for select to authenticated using ((select private.is_staff()));
create policy "staff read offers" on public.slot_offers for select to authenticated using ((select private.is_staff()));
create policy "staff read history" on public.appointment_events for select to authenticated using ((select private.is_staff()));
create policy "staff read emails" on public.email_outbox for select to authenticated using ((select private.is_staff()));

-- Staff: run the day. Column grants keep the audit fields out of reach.
grant insert (service_id, dentist_id, starts_at, status, source, patient_name, patient_email, patient_phone, patient_note, staff_note, request_id)
  on public.appointments to authenticated;
grant update (service_id, dentist_id, starts_at, status, patient_name, patient_email, patient_phone, staff_note)
  on public.appointments to authenticated;
create policy "staff add appointments" on public.appointments for insert to authenticated
  with check ((select private.is_staff()) and source = 'staff');
create policy "staff update appointments" on public.appointments for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

grant update (status) on public.waitlist_entries to authenticated;
create policy "staff update waitlist" on public.waitlist_entries for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

grant insert, delete on public.time_off to authenticated;
create policy "staff add days off" on public.time_off for insert to authenticated with check ((select private.is_staff()));
create policy "staff remove days off" on public.time_off for delete to authenticated using ((select private.is_staff()));

-- Admin: set up the clinic
grant insert, update on public.services, public.dentists to authenticated;
grant insert, delete on public.dentist_services, public.working_hours to authenticated;
grant update on public.clinic_settings, public.clinic_private_settings to authenticated;
grant update (role, full_name), delete on public.staff_members to authenticated;

create policy "admin adds services" on public.services for insert to authenticated with check ((select private.is_admin()));
create policy "admin updates services" on public.services for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin adds dentists" on public.dentists for insert to authenticated with check ((select private.is_admin()));
create policy "admin updates dentists" on public.dentists for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin adds dentist services" on public.dentist_services for insert to authenticated with check ((select private.is_admin()));
create policy "admin removes dentist services" on public.dentist_services for delete to authenticated using ((select private.is_admin()));
create policy "admin adds hours" on public.working_hours for insert to authenticated with check ((select private.is_admin()));
create policy "admin removes hours" on public.working_hours for delete to authenticated using ((select private.is_admin()));
create policy "admin updates clinic" on public.clinic_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin updates private settings" on public.clinic_private_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin updates team" on public.staff_members for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin removes team" on public.staff_members for delete to authenticated using ((select private.is_admin()));

-- Staff functions. The report and schedule functions check the role themselves.
grant execute on function
  public.free_slots(uuid, uuid, date, date, uuid, int),
  public.set_working_hours(uuid, jsonb),
  public.set_dentist_services(uuid, uuid[]),
  public.clinic_report(date, date)
  to authenticated;
