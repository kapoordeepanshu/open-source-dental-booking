import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AppointmentActions, NoteForm } from "@/components/appointment-actions";
import { EmailState } from "@/components/email-state";
import { StatusBadge } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { getClinic, getDentists, getDentistServices } from "@/lib/clinic";
import { EMAIL_NAMES } from "@/lib/email/templates";
import { must, userDb } from "@/lib/supabase/server";
import { dayOf, minutesOf, showDateTime, showDay, showMinutes, showTime } from "@/lib/time";
import type { Appointment, OutboxEmail } from "@/lib/types";

export const metadata: Metadata = { title: "Appointment" };

type Event = { id: number; happened_at: string; actor: string; event: string; detail: { from?: string; to?: string } };

const EVENTS: Record<string, string> = {
  requested: "Requested", booked: "Booked", confirmed: "Confirmed", pending: "Sent back for approval", declined: "Declined", cancelled: "Cancelled",
  completed: "Marked as completed", no_show: "Marked as a no-show", rescheduled: "Moved", attendance_confirmed: "Said they're coming",
};
const SOURCES = { online: "Booked online", staff: "Added by staff", waitlist: "Claimed from the waitlist" };

export default async function AppointmentPage({ params }: PageProps<"/staff/appointments/[id]">) {
  await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const db = await userDb();
  const [clinic, dentists, links, found, events, emails] = await Promise.all([
    getClinic(),
    getDentists(),
    getDentistServices(),
    db.from("appointment_details").select("*").eq("id", id),
    db.from("appointment_events").select("*").eq("appointment_id", id).order("id"),
    db.from("email_outbox").select("*").eq("appointment_id", id).order("created_at"),
  ]);
  const a = (must(found) as Appointment[])[0];
  if (!a) notFound();
  const zone = { timezone: clinic.timezone, currency: clinic.currency };
  const day = dayOf(a.starts_at, zone.timezone);
  const minutes = minutesOf(a.starts_at, zone.timezone);

  return (
    <div className="grid max-w-5xl gap-10 xl:grid-cols-[1fr_20rem]">
      <div className="min-w-0">
        <Link href={`/staff?day=${day}`} className="link inline-flex min-h-11 items-center">Back to {showDateTime(a.starts_at, zone).split(",").slice(0, -1).join(",")}</Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-3xl tracking-tight">{a.patient_name}</h1>
          <StatusBadge status={a.status} />
        </div>
        <p className="mt-2 text-xl font-semibold">{showDay(a.starts_at, zone)}, {showTime(a.starts_at, zone)} to {showTime(a.ends_at, zone)}</p>
        <dl className="mt-5 grid gap-x-8 gap-y-4 border-y border-line py-5 sm:grid-cols-2">
          {[
            ["Treatment", `${a.service_name}, ${showMinutes(a.duration_minutes)}`],
            ["Dentist", a.dentist_name],
            ["Phone", a.patient_phone ? <a key="p" className="link" href={`tel:${a.patient_phone.replace(/[^\d+]/g, "")}`}>{a.patient_phone}</a> : "Not given"],
            ["Email", a.patient_email ? <a key="e" className="link break-all" href={`mailto:${a.patient_email}`}>{a.patient_email}</a> : "Not given"],
            ["How it was booked", SOURCES[a.source]],
            ["Coming?", a.attendance_confirmed_at ? `Yes, they told us on ${showDateTime(a.attendance_confirmed_at, zone)}` : "They haven't said"],
          ].map(([label, value], i) => <div key={i}><dt className="text-sm text-soft">{label}</dt><dd className="font-medium">{value}</dd></div>)}
        </dl>
        {a.patient_note && <div className="mt-5 rounded-xl bg-gum-pale p-5"><h2 className="text-base">Message from the patient</h2><p className="mt-1 whitespace-pre-wrap">{a.patient_note}</p></div>}
        <AppointmentActions
          id={a.id}
          status={a.status}
          started={Date.parse(a.starts_at) <= new Date().getTime()}
          service={a.service_id}
          dentist={a.dentist_id}
          dentists={dentists.filter((d) => d.id === a.dentist_id || links.some((l) => l.dentist_id === d.id && l.service_id === a.service_id))}
          zone={zone}
          day={day}
          time={`${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`}
        />
        <NoteForm id={a.id} note={a.staff_note} />
      </div>
      <aside className="space-y-8">
        <section aria-labelledby="history">
          <h2 id="history" className="text-lg">History</h2>
          {(must(events) as Event[]).length === 0 ? <p className="mt-2 text-soft">No changes since it was booked.</p> : (
            <ol className="mt-3 space-y-3 border-l-2 border-line pl-4">
              {(must(events) as Event[]).map((e) => (
                <li key={e.id}>
                  <span className="font-semibold">{EVENTS[e.event] ?? e.event}</span> by {e.actor === "system" ? "the system" : e.actor === "staff" ? "staff" : "the patient"}
                  {e.detail.from && <span className="block">from {showDateTime(e.detail.from, zone)}</span>}
                  <span className="block text-sm text-soft">{showDateTime(e.happened_at, zone)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section aria-labelledby="emails">
          <h2 id="emails" className="text-lg">Emails</h2>
          {(must(emails) as OutboxEmail[]).length === 0 ? <p className="mt-2 text-soft">None sent for this appointment.</p> : (
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {(must(emails) as OutboxEmail[]).map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2.5"><Link href={`/staff/emails/${e.id}`} className="link">{EMAIL_NAMES[e.kind]}</Link><EmailState status={e.status} /></li>
              ))}
            </ul>
          )}
        </section>
      </aside>
    </div>
  );
}
