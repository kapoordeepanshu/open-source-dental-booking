import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ManageAppointment } from "@/components/manage-appointment";
import { getClinic } from "@/lib/clinic";
import { readSignedId } from "@/lib/links";
import { must, serverDb } from "@/lib/supabase/server";
import { addDays, dayOf } from "@/lib/time";
import type { Appointment } from "@/lib/types";

export const metadata: Metadata = { title: "Your appointment", robots: { index: false, follow: false } };

export default async function AppointmentPage({ params, searchParams }: PageProps<"/appointment/[token]">) {
  const [{ token }, query, clinic] = await Promise.all([params, searchParams, getClinic()]);
  const id = readSignedId("appointment", token);
  if (!id) notFound();
  const found = must(await serverDb().from("appointment_details").select("*").eq("id", id)) as Appointment[];
  if (!found[0]) notFound();
  const appointment = found[0];
  const today = dayOf(new Date(), clinic.timezone);
  const now = new Date().getTime();
  return (
    <ManageAppointment
      token={token}
      // Only what the page shows: staff notes stay on the server.
      appointment={{
        service_id: appointment.service_id,
        dentist_id: appointment.dentist_id,
        service_name: appointment.service_name,
        dentist_name: appointment.dentist_name,
        patient_name: appointment.patient_name,
        starts_at: appointment.starts_at,
        status: appointment.status,
        duration_minutes: appointment.duration_minutes,
        tooth_area: appointment.tooth_area,
        attending: Boolean(appointment.attendance_confirmed_at),
      }}
      clinic={clinic}
      today={today}
      lastDay={addDays(today, clinic.max_advance_days)}
      past={Date.parse(appointment.starts_at) <= now}
      changeable={Date.parse(appointment.starts_at) - now >= clinic.cancel_cutoff_hours * 3_600_000}
      isNew={query.new === "1"}
      open={query.do === "cancel" || query.do === "reschedule" ? query.do : null}
    />
  );
}
