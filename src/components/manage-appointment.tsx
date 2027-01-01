"use client";

import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { cancelAction, confirmAttendanceAction, rescheduleAction } from "@/app/(public)/actions";
import { SlotPicker } from "@/components/slot-picker";
import { Alert, Submit } from "@/components/ui";
import { showDay, showMinutes, showTime } from "@/lib/time";
import type { ActionResult, Appointment, Clinic } from "@/lib/types";

type Props = {
  token: string;
  appointment: Pick<Appointment, "service_id" | "dentist_id" | "service_name" | "dentist_name" | "patient_name" | "starts_at" | "status" | "duration_minutes" | "tooth_area"> & { attending: boolean };
  clinic: Clinic;
  today: string;
  lastDay: string;
  past: boolean;
  changeable: boolean;
  isNew: boolean;
  open: "cancel" | "reschedule" | null;
};

export function ManageAppointment({ token, appointment: a, clinic, today, lastDay, past, changeable, isNew, open }: Props) {
  const live = (a.status === "confirmed" || a.status === "pending") && !past;
  const [panel, setPanel] = useState(live && changeable ? open : null);
  const [start, setStart] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  const [refresh, setRefresh] = useState(0);
  const [pending, begin] = useTransition();

  const run = (action: () => Promise<ActionResult>, success: string) =>
    begin(async () => {
      setError(undefined);
      const result = await action();
      if (result.error) {
        setError(result.error);
        setStart(null);
        setRefresh((n) => n + 1);
      } else {
        setDone(success);
        setPanel(null);
        setStart(null);
      }
    });

  const first = a.patient_name.split(" ")[0];
  const heading =
    a.status === "cancelled" ? "This appointment is cancelled"
    : a.status === "declined" ? "The clinic couldn't confirm this time"
    : past ? "This appointment has passed"
    : a.status === "pending" ? (isNew ? `Request sent, ${first}` : "Waiting for the clinic to confirm")
    : isNew ? `You're booked in, ${first}`
    : "Your appointment";

  return (
    <div className="wrap grid gap-10 pt-10 lg:grid-cols-[1fr_17rem]">
      <div className="min-w-0 max-w-2xl">
        <h1 className="text-4xl tracking-tight">{heading}</h1>
        {isNew && live && !done && (
          <p className="mt-3 text-lg">
            {a.status === "pending" ? "The time is held for you. We'll email you when the clinic confirms it." : "We've emailed you the details, with a link back to this page."}
          </p>
        )}
        {done && <div className="mt-5"><Alert tone="good">{done}</Alert></div>}

        <div className={`mt-6 rounded-xl p-6 ${live ? "bg-mark-pale" : "bg-mist"}`}>
          <p className={`text-2xl font-bold leading-snug ${a.status === "cancelled" || a.status === "declined" ? "line-through decoration-2" : ""}`}>
            {showDay(a.starts_at, clinic)} at {showTime(a.starts_at, clinic)}
          </p>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            {[
              ["Treatment", `${a.service_name}, ${showMinutes(a.duration_minutes)}`],
              ["With", a.dentist_name],
              ["For", a.patient_name],
              ...(clinic.address ? [["Where", clinic.address]] : []),
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-soft">{label}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        {error && !panel && <div className="mt-5"><Alert>{error}</Alert></div>}

        {live && (
          <div className="mt-6 flex flex-wrap gap-3">
            {a.status === "confirmed" &&
              (a.attending ? (
                !done && <div className="w-full"><Alert tone="good">You&apos;ve told us you&apos;ll be there. See you soon.</Alert></div>
              ) : (
                <Submit type="button" pending={pending && !panel} className="btn btn-main" onClick={() => run(() => confirmAttendanceAction(token), "Thanks, we'll see you then.")}>
                  Yes, I&apos;ll be there
                </Submit>
              ))}
            {changeable && (
              <>
                <button type="button" className="btn" aria-expanded={panel === "reschedule"} onClick={() => setPanel(panel === "reschedule" ? null : "reschedule")}>
                  Choose a different time
                </button>
                <button type="button" className="btn btn-bad" aria-expanded={panel === "cancel"} onClick={() => setPanel(panel === "cancel" ? null : "cancel")}>
                  Cancel appointment
                </button>
              </>
            )}
            <a href={`/appointment/${token}/calendar`} className="btn">
              <CalendarPlus aria-hidden className="size-4.5" />
              Add to calendar
            </a>
          </div>
        )}
        {live && !changeable && (
          <p className="mt-5">
            It&apos;s too close to the appointment to change it online.{clinic.phone && <> Call us on <a className="link" href={`tel:${clinic.phone.replace(/[^\d+]/g, "")}`}>{clinic.phone}</a>.</>}
          </p>
        )}

        {panel === "cancel" && (
          <section aria-label="Cancel appointment" className="panel mt-6 p-5">
            <h2 className="text-xl">Cancel this appointment?</h2>
            <p className="mt-2">We&apos;ll offer the time to someone on the waitlist, so you may not be able to get it back.</p>
            {error && <div className="mt-4"><Alert>{error}</Alert></div>}
            <div className="mt-5 flex flex-wrap gap-3">
              <Submit type="button" pending={pending} className="btn btn-bad" onClick={() => run(() => cancelAction(token), "Your appointment is cancelled. We've emailed you to confirm.")}>
                Yes, cancel it
              </Submit>
              <button type="button" className="btn" onClick={() => setPanel(null)}>Keep my appointment</button>
            </div>
          </section>
        )}

        {panel === "reschedule" && (
          <section aria-label="Choose a different time" className="panel mt-6 p-5">
            <h2 className="text-xl">Choose a different time with {a.dentist_name}</h2>
            <p className="mb-4 mt-2 text-soft">You keep your current time until you confirm the new one.</p>
            {error && <div className="mb-4"><Alert>{error}</Alert></div>}
            <SlotPicker service={a.service_id} dentist={a.dentist_id} zone={clinic} today={today} lastDay={lastDay} value={start} onChange={setStart} appointment={token} refresh={refresh} />
            <Submit type="button" disabled={!start || pending} pending={pending} onClick={() => run(() => rescheduleAction(token, null, new Date(start!).toISOString()), "Your appointment has moved. We've emailed you the new time.")}>
              {start ? `Move to ${showDay(start, clinic)} at ${showTime(start, clinic)}` : "Choose a time above"}
            </Submit>
          </section>
        )}

        {!live && <Link href="/book" className="btn btn-main mt-6">Book another appointment</Link>}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/teeth/${a.tooth_area}.webp`} alt="" width={1000} height={820} className="hidden w-full self-start rounded-3xl bg-mark object-contain py-8 lg:block" />
    </div>
  );
}
