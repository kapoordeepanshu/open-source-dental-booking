import { z } from "zod";
import { isDay } from "@/lib/time";

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`);
const day = z.string().refine(isDay, "Choose a date");
const checkbox = z.preprocess((value) => value === "on" || value === true, z.boolean());
const optionalId = z.preprocess((value) => value || null, z.uuid().nullable());
const wholeNumber = (min: number, max: number) =>
  z.coerce.number("Enter a number").int("Use a whole number").min(min, `Use ${min} or more`).max(max, `Use ${max} or less`);

export const patientFields = {
  name: text(120).min(2, "Enter your full name"),
  email: z.email("Enter an email address such as name@example.com").max(200),
  phone: text(40).refine((value) => value.replace(/\D/g, "").length >= 7, "Enter a phone number we can reach you on"),
};

export const bookingSchema = z.object({
  service: z.uuid(),
  dentist: optionalId,
  start: z.iso.datetime({ offset: true }),
  request: z.uuid(),
  note: text(1000).default(""),
  ...patientFields,
});

export const waitlistSchema = z
  .object({
    service: z.uuid(),
    dentist: optionalId,
    from: day,
    to: day,
    part: z.enum(["any", "morning", "afternoon"]),
    ...patientFields,
  })
  .refine((value) => value.to >= value.from, { path: ["to"], message: "Choose a date after the first one" });

export const staffBookingSchema = z.object({
  service: z.uuid("Choose a treatment"),
  dentist: z.uuid("Choose a dentist"),
  date: day,
  time: z.string().regex(/^\d{2}:\d{2}$/, "Choose a time"),
  name: text(120).min(2, "Enter the patient's name"),
  email: z.preprocess((value) => value || null, z.email("Check this email address").max(200).nullable()),
  phone: text(40).default(""),
  note: text(2000).default(""),
  request: z.uuid(),
}).refine((value) => value.email || value.phone, { path: ["phone"], message: "Enter a phone number or an email address" });

export const serviceSchema = z.object({
  name: text(120).min(2, "Enter a name"),
  description: text(500).default(""),
  duration_minutes: wholeNumber(5, 480),
  buffer_minutes: wholeNumber(0, 120),
  price_cents: z.preprocess(
    (value) => (value === "" || value === undefined ? null : Math.round(Number(value) * 100)),
    z.number("Enter a price such as 55 or 55.50").min(0, "Use 0 or more").nullable(),
  ),
  requires_approval: checkbox,
  tooth_area: z.enum(["all", "front", "back", "wisdom", "single"]),
  active: checkbox,
  sort_order: wholeNumber(0, 1000),
});

export const dentistSchema = z.object({
  name: text(120).min(2, "Enter a name"),
  title: text(120).default(""),
  bio: text(600).default(""),
  active: checkbox,
  sort_order: wholeNumber(0, 1000),
});

export const clinicSchema = z.object({
  name: text(120).min(2, "Enter the clinic's name"),
  intro: text(400),
  email: z.union([z.literal(""), z.email("Check this email address")]),
  phone: text(40),
  address: text(300),
  timezone: text(60).min(1, "Enter a time zone"),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a three-letter code such as GBP"),
  slot_step_minutes: wholeNumber(5, 120),
  min_notice_minutes: wholeNumber(0, 20160),
  max_advance_days: wholeNumber(1, 365),
  cancel_cutoff_hours: wholeNumber(0, 168),
  reminder_hours: wholeNumber(1, 168),
  waitlist_notice_minutes: wholeNumber(0, 20160),
  max_upcoming_per_email: wholeNumber(1, 50),
});

const clock = z.string().regex(/^\d{2}:\d{2}$/, "Enter a time");
export const hoursSchema = z
  .array(z.object({ weekday: z.number().int().min(0).max(6), start_time: clock, end_time: clock }))
  .max(30)
  .superRefine((list, context) => {
    for (const a of list) {
      if (a.end_time <= a.start_time) context.addIssue({ code: "custom", message: "Each finish time must be later than its start time." });
      if (list.some((b) => b !== a && b.weekday === a.weekday && a.start_time < b.end_time && b.start_time < a.end_time)) {
        context.addIssue({ code: "custom", message: "Two shifts on the same day overlap." });
      }
    }
  });

export const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Check the form and try again.";
