import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DaySchedule } from "@/components/day-schedule";
import { RequestList } from "@/components/request-list";
import { requireStaff } from "@/lib/auth";
import { getClinic, getDentists } from "@/lib/clinic";
import { must, userDb } from "@/lib/supabase/server";
import { addDays, clinicMoment, dayOf, isDay, showDate } from "@/lib/time";
import type { Appointment, TimeOff, WorkingHours } from "@/lib/types";

export const metadata: Metadata = { title: "Day" };

export default async function DayPage({ searchParams }: PageProps<"/staff">) {
  await requireStaff();
  const [clinic, { day: wanted }] = await Promise.all([getClinic(), searchParams]);
  const today = dayOf(new Date(), clinic.timezone);
  const day = isDay(wanted) ? wanted : today;
  const from = clinicMoment(day, "00:00", clinic.timezone).toISOString();
  const to = clinicMoment(addDays(day, 1), "00:00", clinic.timezone).toISOString();
  const db = await userDb();
  const [dentists, appointments, hours, off, requests] = await Promise.all([
    getDentists(),
    db.from("appointment_details").select("*").gte("starts_at", from).lt("starts_at", to).not("status", "in", "(cancelled,declined)").order("starts_at"),
    db.from("working_hours").select("*").eq("weekday", new Date(`${day}T00:00:00Z`).getUTCDay()),
    db.from("time_off").select("*").lt("starts_at", to).gt("ends_at", from),
    db.from("appointment_details").select("*").eq("status", "pending").gt("starts_at", new Date().toISOString()).order("starts_at").limit(20),
  ]);
  const list = must(appointments) as Appointment[];
  const waiting = must(requests) as Appointment[];
  const arrow = "btn size-11 p-0";

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl tracking-tight">{day === today ? "Today" : showDate(day, clinic, { weekday: "long" })}</h1>
          <p className="text-soft">
            {showDate(day, clinic, { day: "numeric", month: "long", year: "numeric" })}, {list.length === 1 ? "1 appointment" : `${list.length} appointments`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/staff?day=${addDays(day, -1)}`} className={arrow} aria-label="Previous day"><ChevronLeft aria-hidden className="size-5" /></Link>
          {day !== today && <Link href="/staff" className="btn">Today</Link>}
          <Link href={`/staff?day=${addDays(day, 1)}`} className={arrow} aria-label="Next day"><ChevronRight aria-hidden className="size-5" /></Link>
          <Link href={`/staff/appointments/new?day=${day < today ? today : day}`} className="btn btn-main"><Plus aria-hidden className="size-4.5" />Add appointment</Link>
        </div>
      </div>

      {waiting.length > 0 && <RequestList requests={waiting} zone={{ timezone: clinic.timezone, currency: clinic.currency }} />}

      <DaySchedule
        appointments={list}
        dentists={dentists}
        hours={must(hours) as WorkingHours[]}
        off={must(off) as TimeOff[]}
        zone={{ timezone: clinic.timezone, currency: clinic.currency }}
        now={day === today ? new Date().toISOString() : null}
        dayStart={from}
      />
    </>
  );
}
