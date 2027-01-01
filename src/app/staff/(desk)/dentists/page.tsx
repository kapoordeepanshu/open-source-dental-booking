import type { Metadata } from "next";
import Link from "next/link";
import { AddDentistForm, TimeOffForm } from "@/components/setup-forms";
import { TimeOffList } from "@/components/time-off-list";
import { requireStaff } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { must, userDb } from "@/lib/supabase/server";
import { dayOf } from "@/lib/time";
import type { Dentist, TimeOff, WorkingHours } from "@/lib/types";

export const metadata: Metadata = { title: "Dentists and hours" };

const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default async function DentistsPage() {
  const staff = await requireStaff();
  const db = await userDb();
  const [clinic, dentists, hours, off] = await Promise.all([
    getClinic(),
    db.from("dentists").select("*").order("sort_order").order("name"),
    db.from("working_hours").select("*"),
    db.from("time_off").select("*").is("dentist_id", null).gt("ends_at", new Date().toISOString()).order("starts_at"),
  ]);
  const week = must(hours) as WorkingHours[];
  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl tracking-tight">Dentists and hours</h1>
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {(must(dentists) as Dentist[]).map((d) => {
          const days = [1, 2, 3, 4, 5, 6, 0].filter((w) => week.some((h) => h.dentist_id === d.id && h.weekday === w)).map((w) => SHORT[w]);
          return (
            <li key={d.id}>
              <Link href={`/staff/dentists/${d.id}`} className="flex min-h-18 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 hover:bg-mist sm:px-3">
                <span><span className="block font-semibold">{d.name}</span><span className="text-sm text-soft">{d.active ? d.title : "Hidden from patients"}</span></span>
                <span className={days.length ? "text-soft" : "font-medium text-wait"}>{days.length ? days.join(", ") : "No hours set"}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {staff.role === "admin" && <AddDentistForm />}
      <section aria-labelledby="closed" className="mt-12">
        <h2 id="closed" className="text-xl">When the whole clinic is closed</h2>
        <p className="mt-1 text-soft">Public holidays and training days. Nobody can book online in these times.</p>
        <TimeOffList list={must(off) as TimeOff[]} zone={clinic} />
        <div className="panel mt-5 p-5"><TimeOffForm dentist={null} today={dayOf(new Date(), clinic.timezone)} /></div>
      </section>
    </div>
  );
}
