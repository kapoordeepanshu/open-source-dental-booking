import { expect, test } from "vitest";
import { calendarFile } from "@/lib/calendar";
import { EMAIL_NAMES, renderEmail } from "@/lib/email/templates";
import type { Clinic } from "@/lib/types";

const clinic = { name: "Smith & Sons <Dental>", address: "1 High St, Bristol", phone: "0117 496 0000", email: "hi@clinic.example", timezone: "Europe/London", currency: "GBP" } as Clinic;
const id = "3f2b8c1e-7a4d-4e6b-9c0a-1d2e3f4a5b6c";
const payload = {
  patient_name: "<b>Alex</b> Morgan", service: "Check-up", dentist: "Dr Osei", starts_at: "2027-07-15T08:00:00Z", status: "confirmed",
  date_from: "2027-07-01", date_to: "2027-07-20", waitlist_entry_id: id, offer_id: id,
};
const render = (kind: string, more = {}) => renderEmail({ kind, appointment_id: id, payload: { ...payload, ...more } }, clinic);

test("every email has a subject, a text version and no raw HTML from a patient", () => {
  for (const kind of Object.keys(EMAIL_NAMES)) {
    const email = render(kind);
    expect(email.subject.length, kind).toBeGreaterThan(5);
    expect(email.text, kind).toContain("https://book.clinic.example/");
    expect(email.html, kind).not.toContain("<b>Alex");
    expect(email.html, kind).toContain("Smith &amp; Sons &lt;Dental&gt;");
    expect(email.html + email.text, kind).not.toMatch(/undefined|Invalid Date/);
  }
});

test("the reminder can confirm, move and cancel, in the clinic's time", () => {
  const { text, subject } = render("booking_reminder");
  expect(subject).toBe("Reminder: Thursday 15 July at 09:00");
  for (const step of ["confirm", "reschedule", "cancel"]) expect(text).toMatch(new RegExp(`/appointment/[\\w-]+\\?do=${step}`));
});

test("a request waiting for approval is never called booked", () => {
  expect(render("booking_requested").text).toContain("held for you");
  expect(render("booking_rescheduled", { status: "pending" }).subject).toContain("New time requested");
});

test("the calendar file is well formed", () => {
  const file = calendarFile(
    { id, starts_at: "2027-07-15T08:00:00Z", ends_at: "2027-07-15T08:30:00Z", service_name: "Check-up; full, with é and a very long name that goes on and on", dentist_name: "Dr Osei", status: "pending" },
    clinic,
    `https://book.clinic.example/appointment/${"x".repeat(60)}`,
  );
  expect(file).toContain("DTSTART:20270715T080000Z\r\nDTEND:20270715T083000Z");
  expect(file).toContain("Check-up\\; full\\, with é");
  expect(file).toContain("STATUS:TENTATIVE");
  for (const line of file.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
});
