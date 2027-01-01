// The database raises short codes. These are the words people see.
const MESSAGES: Record<string, string> = {
  slot_taken: "Someone has just taken that time. Choose another one.",
  duplicate_booking: "You already have an appointment that overlaps this time. Use the link in your confirmation email to change it.",
  too_many_bookings: "This email address already has the most upcoming appointments we allow. Cancel one first, or call the clinic.",
  service_unavailable: "This treatment can't be booked online at the moment.",
  too_late: "It's too close to the appointment to change it online. Call the clinic instead.",
  appointment_closed: "This appointment can't be changed any more.",
  appointment_not_started: "You can only mark this after the appointment has started.",
  invalid_status_change: "That change isn't possible from the current status. Reload the page to see the latest.",
  not_waiting: "You're no longer on the waitlist for this treatment.",
  not_found: "We couldn't find that.",
  request_reused: "Something went wrong with this form. Reload the page and try again.",
  last_admin: "The clinic needs at least one admin. Make someone else an admin first.",
  not_allowed: "Only an admin can change this.",
  invalid_timezone: "That time zone isn't recognised. Use a name such as Europe/London.",
  appointments_no_double_booking: "This dentist already has an appointment that overlaps that time.",
  appointments_no_duplicate_patient: "This patient already has an appointment that overlaps that time.",
  email_exists: "Someone with this email address already has an account.",
  "row-level security": "Only an admin can change this.",
};

export function explain(error: unknown) {
  const text = error instanceof Error ? error.message : typeof error === "object" && error && "message" in error ? String(error.message) : String(error);
  const known = Object.keys(MESSAGES).find((code) => text.includes(code));
  if (known) return MESSAGES[known];
  console.error(error);
  return "Something went wrong on our side. Try again in a moment.";
}
