import { expect, test } from "vitest";
import { explain } from "@/lib/messages";
import { bookingSchema, hoursSchema, serviceSchema, staffBookingSchema, waitlistSchema } from "@/lib/validation";

const id = "3f2b8c1e-7a4d-4e6b-9c0a-1d2e3f4a5b6c";
const patient = { name: " Alex Morgan ", email: "alex@example.com", phone: "07700 900123" };
const booking = { service: id, dentist: "", start: "2027-01-15T09:00:00.000Z", request: id, ...patient };

test("a booking is tidied, and wrong details are named", () => {
  const good = bookingSchema.parse(booking);
  expect(good).toMatchObject({ name: "Alex Morgan", dentist: null, note: "" });
  const bad = bookingSchema.safeParse({ ...booking, name: "A", email: "alex@", phone: "123" });
  expect(bad.error!.issues.map((i) => i.path[0])).toEqual(["name", "email", "phone"]);
});

test("waitlist dates have to be in order", () => {
  const entry = { service: id, dentist: id, part: "any", ...patient };
  expect(waitlistSchema.safeParse({ ...entry, from: "2027-01-10", to: "2027-01-10" }).success).toBe(true);
  expect(waitlistSchema.safeParse({ ...entry, from: "2027-01-10", to: "2027-01-09" }).success).toBe(false);
});

test("staff need one way to reach the patient", () => {
  const entry = { service: id, dentist: id, date: "2027-01-10", time: "09:00", name: "Sam", request: id };
  expect(staffBookingSchema.safeParse({ ...entry, email: "", phone: "" }).success).toBe(false);
  expect(staffBookingSchema.safeParse({ ...entry, email: "", phone: "0117" }).success).toBe(true);
});

test("prices are stored in cents, without rounding surprises", () => {
  const service = { name: "Filling", duration_minutes: "30", buffer_minutes: "0", tooth_area: "single", sort_order: "1" };
  expect(serviceSchema.parse({ ...service, price_cents: "19.99" }).price_cents).toBe(1999);
  expect(serviceSchema.parse({ ...service, price_cents: "" }).price_cents).toBeNull();
  expect(serviceSchema.safeParse({ ...service, price_cents: "about 20" }).success).toBe(false);
  expect(serviceSchema.parse({ ...service, price_cents: "0", active: "on" })).toMatchObject({ active: true, requires_approval: false });
});

test("shifts can touch but not overlap", () => {
  const shift = (start_time: string, end_time: string, weekday = 1) => ({ weekday, start_time, end_time });
  expect(hoursSchema.safeParse([shift("09:00", "13:00"), shift("13:00", "17:00")]).success).toBe(true);
  expect(hoursSchema.safeParse([shift("09:00", "13:00"), shift("12:00", "17:00", 2)]).success).toBe(true);
  expect(hoursSchema.safeParse([shift("09:00", "13:00"), shift("12:00", "17:00")]).success).toBe(false);
  expect(hoursSchema.safeParse([shift("17:00", "09:00")]).success).toBe(false);
});

test("database errors become plain words", () => {
  expect(explain(new Error("slot_taken"))).toContain("just taken that time");
  expect(explain({ message: 'conflicting key value violates exclusion constraint "appointments_no_double_booking"' })).toContain("already has an appointment");
});
