export type AppointmentStatus = "pending" | "confirmed" | "completed" | "no_show" | "cancelled" | "declined";
export type ToothArea = "all" | "front" | "back" | "wisdom" | "single";
export type DayPart = "any" | "morning" | "afternoon";

export type Clinic = {
  name: string;
  intro: string;
  email: string;
  phone: string;
  address: string;
  timezone: string;
  currency: string;
  slot_step_minutes: number;
  min_notice_minutes: number;
  max_advance_days: number;
  cancel_cutoff_hours: number;
  reminder_hours: number;
  waitlist_notice_minutes: number;
  max_upcoming_per_email: number;
};

export type Service = {
  id: string;
  name: string;
  description: string;
  duration_minutes: number;
  buffer_minutes: number;
  price_cents: number | null;
  requires_approval: boolean;
  tooth_area: ToothArea;
  active: boolean;
  sort_order: number;
};

export type Dentist = {
  id: string;
  name: string;
  title: string;
  bio: string;
  active: boolean;
  sort_order: number;
};

export type DentistService = { dentist_id: string; service_id: string };

export type WorkingHours = { dentist_id: string; weekday: number; start_time: string; end_time: string };

export type TimeOff = { id: string; dentist_id: string | null; starts_at: string; ends_at: string; reason: string };

export type Slot = { dentist_id: string; starts_at: string };

export type Appointment = {
  id: string;
  service_id: string;
  dentist_id: string;
  starts_at: string;
  ends_at: string;
  status: AppointmentStatus;
  source: "online" | "staff" | "waitlist";
  patient_name: string;
  patient_email: string | null;
  patient_phone: string;
  patient_note: string;
  staff_note: string;
  attendance_confirmed_at: string | null;
  reminder_queued_at: string | null;
  created_at: string;
  service_name: string;
  duration_minutes: number;
  tooth_area: ToothArea;
  requires_approval: boolean;
  dentist_name: string;
};

export type WaitlistEntry = {
  id: string;
  service_id: string;
  dentist_id: string | null;
  patient_name: string;
  patient_email: string;
  patient_phone: string;
  date_from: string;
  date_to: string;
  part_of_day: DayPart;
  status: "waiting" | "booked" | "removed" | "expired";
  created_at: string;
  service_name: string;
  dentist_name: string | null;
  offers: number;
};

export type EmailStatus = "queued" | "sending" | "sent" | "delivered" | "bounced" | "failed" | "logged";

export type OutboxEmail = {
  id: string;
  kind: string;
  to_email: string;
  appointment_id: string | null;
  payload: Record<string, string>;
  status: EmailStatus;
  attempts: number;
  send_key: string;
  last_error: string | null;
  created_at: string;
  sent_at: string | null;
};

export type StaffMember = { user_id: string; email: string; full_name: string; role: "admin" | "staff" };

/** What a form action sends back to the page. */
export type ActionResult = { ok?: boolean; error?: string; message?: string };
