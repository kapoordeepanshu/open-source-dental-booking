import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { StaffBookingForm } from "@/components/staff-booking-form";
import { requireStaff } from "@/lib/auth";
import { getBookable, getClinic } from "@/lib/clinic";
import { dayOf, isDay } from "@/lib/time";

export const metadata: Metadata = { title: "Add appointment" };

export default async function NewAppointmentPage({ searchParams }: PageProps<"/staff/appointments/new">) {
  await requireStaff();
  const [clinic, bookable, { day }] = await Promise.all([getClinic(), getBookable(), searchParams]);
  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl tracking-tight">Add appointment</h1>
      <p className="mt-2 text-soft">For patients who phone or ask at the desk. It&apos;s confirmed straight away.</p>
      {bookable.services.length === 0 ? (
        <p className="mt-6 rounded-xl bg-mist p-5">Add a treatment and a dentist who offers it first.</p>
      ) : (
        <StaffBookingForm {...bookable} zone={{ timezone: clinic.timezone, currency: clinic.currency }} day={isDay(day) ? day : dayOf(new Date(), clinic.timezone)} request={randomUUID()} />
      )}
    </div>
  );
}
