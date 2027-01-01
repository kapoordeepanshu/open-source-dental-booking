-- Open Source Dental Booking: tables, constraints and indexes.
-- One clinic per Supabase project.

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

-- Helpers that must never be reachable through the public API live here.
create schema if not exists private;

create type public.appointment_status as enum
  ('pending', 'confirmed', 'completed', 'no_show', 'cancelled', 'declined');
create type public.booking_source as enum ('online', 'staff', 'waitlist');
create type public.staff_role as enum ('admin', 'staff');
create type public.waitlist_status as enum ('waiting', 'booked', 'removed', 'expired');
create type public.day_part as enum ('any', 'morning', 'afternoon');
create type public.email_status as enum
  ('queued', 'sending', 'sent', 'delivered', 'bounced', 'failed', 'logged');
-- Which teeth the service is about. Only used to draw the dental chart.
create type public.tooth_area as enum ('all', 'front', 'back', 'wisdom', 'single');

create table public.clinic_settings (
  id boolean primary key default true check (id),
  name text not null default 'Your Dental Clinic' check (char_length(name) between 1 and 120),
  intro text not null default '' check (char_length(intro) <= 400),
  email text not null default '' check (char_length(email) <= 200),
  phone text not null default '' check (char_length(phone) <= 40),
  address text not null default '' check (char_length(address) <= 300),
  timezone text not null default 'Europe/London',
  currency text not null default 'GBP' check (currency ~ '^[A-Z]{3}$'),
  slot_step_minutes int not null default 15 check (slot_step_minutes between 5 and 120),
  min_notice_minutes int not null default 120 check (min_notice_minutes between 0 and 20160),
  max_advance_days int not null default 60 check (max_advance_days between 1 and 365),
  cancel_cutoff_hours int not null default 2 check (cancel_cutoff_hours between 0 and 168),
  reminder_hours int not null default 24 check (reminder_hours between 1 and 168),
  waitlist_notice_minutes int not null default 60 check (waitlist_notice_minutes between 0 and 20160),
  max_upcoming_per_email int not null default 5 check (max_upcoming_per_email between 1 and 50),
  updated_at timestamptz not null default now()
);

-- Kept apart from clinic_settings because that table is readable by everyone.
create table public.clinic_private_settings (
  id boolean primary key default true check (id),
  notify_email text not null default '' check (char_length(notify_email) <= 200)
);

create table public.staff_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role public.staff_role not null default 'staff',
  created_at timestamptz not null default now()
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '' check (char_length(description) <= 500),
  duration_minutes int not null check (duration_minutes between 5 and 480),
  buffer_minutes int not null default 0 check (buffer_minutes between 0 and 120),
  price_cents int check (price_cents >= 0),
  requires_approval boolean not null default false,
  tooth_area public.tooth_area not null default 'all',
  active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table public.dentists (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  title text not null default '' check (char_length(title) <= 120),
  bio text not null default '' check (char_length(bio) <= 600),
  active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table public.dentist_services (
  dentist_id uuid not null references public.dentists (id) on delete cascade,
  service_id uuid not null references public.services (id) on delete cascade,
  primary key (dentist_id, service_id)
);
create index dentist_services_service_idx on public.dentist_services (service_id);

-- Weekly hours in the clinic's own time zone. Two rows on one day make a lunch break.
create table public.working_hours (
  id uuid primary key default gen_random_uuid(),
  dentist_id uuid not null references public.dentists (id) on delete cascade,
  weekday int not null check (weekday between 0 and 6), -- 0 is Sunday
  start_time time not null,
  end_time time not null,
  check (end_time > start_time)
);
create index working_hours_dentist_idx on public.working_hours (dentist_id, weekday);

create table public.time_off (
  id uuid primary key default gen_random_uuid(),
  dentist_id uuid references public.dentists (id) on delete cascade, -- null closes the whole clinic
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text not null default '' check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index time_off_range_idx on public.time_off (starts_at, ends_at);

create table public.waitlist_entries (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services (id),
  dentist_id uuid references public.dentists (id), -- null means any dentist
  patient_name text not null check (char_length(patient_name) between 1 and 120),
  patient_email text not null check (char_length(patient_email) between 3 and 200),
  patient_phone text not null default '' check (char_length(patient_phone) <= 40),
  date_from date not null,
  date_to date not null,
  part_of_day public.day_part not null default 'any',
  status public.waitlist_status not null default 'waiting',
  created_at timestamptz not null default now(),
  check (date_to >= date_from)
);
create unique index waitlist_one_active_entry
  on public.waitlist_entries (lower(patient_email), lower(patient_name), service_id)
  where status = 'waiting';
create index waitlist_waiting_idx on public.waitlist_entries (date_from, date_to) where status = 'waiting';

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services (id),
  dentist_id uuid not null references public.dentists (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  busy tstzrange not null, -- appointment plus clean-up time; set by a trigger
  status public.appointment_status not null default 'confirmed',
  source public.booking_source not null default 'online',
  patient_name text not null check (char_length(patient_name) between 1 and 120),
  patient_email text check (char_length(patient_email) between 3 and 200),
  patient_phone text not null default '' check (char_length(patient_phone) <= 40),
  patient_note text not null default '' check (char_length(patient_note) <= 1000),
  staff_note text not null default '' check (char_length(staff_note) <= 2000),
  patient_key text generated always as
    (lower(coalesce(patient_email, patient_phone)) || '|' || lower(btrim(patient_name))) stored,
  request_id uuid unique, -- a repeated form submission returns the first booking
  attendance_confirmed_at timestamptz,
  scheduled_at timestamptz not null default now(), -- when the current time was chosen
  reminder_queued_at timestamptz,
  created_at timestamptz not null default now(),
  check (source = 'staff' or patient_email is not null),

  -- The guarantee against double booking. Whatever the app does, PostgreSQL
  -- refuses a second live appointment that overlaps for the same dentist.
  constraint appointments_no_double_booking
    exclude using gist (dentist_id with =, busy with &&)
    where (status not in ('cancelled', 'declined')),

  -- The same person cannot hold two overlapping appointments.
  constraint appointments_no_duplicate_patient
    exclude using gist (patient_key with =, busy with &&)
    where (status not in ('cancelled', 'declined'))
);
create index appointments_starts_idx on public.appointments (starts_at);
create index appointments_status_idx on public.appointments (status, starts_at);
create index appointments_email_idx on public.appointments (lower(patient_email));

create table public.slot_offers (
  id uuid primary key default gen_random_uuid(),
  waitlist_entry_id uuid not null references public.waitlist_entries (id) on delete cascade,
  dentist_id uuid not null references public.dentists (id),
  starts_at timestamptz not null,
  appointment_id uuid references public.appointments (id) on delete set null,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (waitlist_entry_id, dentist_id, starts_at)
);

create table public.appointment_events (
  id bigint generated always as identity primary key,
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  happened_at timestamptz not null default now(),
  actor text not null, -- 'patient', 'staff' or 'system'
  actor_user uuid,
  event text not null,
  detail jsonb not null default '{}'
);
create index appointment_events_idx on public.appointment_events (appointment_id, id);

-- Emails are written here in the same transaction as the booking, then sent.
-- A crash or an outage at the email provider can delay one but not lose it.
create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  to_email text not null,
  appointment_id uuid references public.appointments (id) on delete cascade,
  payload jsonb not null default '{}',
  status public.email_status not null default 'queued',
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  send_key uuid not null default gen_random_uuid(), -- the provider ignores a second send with the same key
  provider_id text,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index email_outbox_due_idx on public.email_outbox (next_attempt_at) where status in ('queued', 'sending');
create index email_outbox_provider_idx on public.email_outbox (provider_id);
create index email_outbox_appointment_idx on public.email_outbox (appointment_id);

create table private.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits int not null default 1,
  primary key (key, window_start)
);

insert into public.clinic_settings (id) values (true);
insert into public.clinic_private_settings (id) values (true);
