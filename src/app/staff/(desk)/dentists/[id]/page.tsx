import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DentistForm, HoursForm, TimeOffForm } from "@/components/setup-forms";
import { TimeOffList } from "@/components/time-off-list";
import { requireStaff } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { must, userDb } from "@/lib/supabase/server";
import { dayOf } from "@/lib/time";
import type { Dentist, DentistService, Service, TimeOff, WorkingHours } from "@/lib/types";

export const metadata: Metadata = { title: "Dentist" };

export default async function DentistPage({ params }: PageProps<"/staff/dentists/[id]">) {
  const staff = await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const db = await userDb();
  const [clinic, found, services, links, hours, off] = await Promise.all([
    getClinic(),
    db.from("dentists").select("*").eq("id", id),
    db.from("services").select("*").order("sort_order").order("name"),
    db.from("dentist_services").select("*").eq("dentist_id", id),
    db.from("working_hours").select("*").eq("dentist_id", id),
    db.from("time_off").select("*").eq("dentist_id", id).gt("ends_at", new Date().toISOString()).order("starts_at"),
  ]);
  const dentist = (must(found) as Dentist[])[0];
  if (!dentist) notFound();
  const admin = staff.role === "admin";
  return (
    <div className="max-w-3xl">
      <Link href="/staff/dentists" className="link inline-flex min-h-11 items-center">All dentists</Link>
      <h1 className="text-3xl tracking-tight">{dentist.name}</h1>
      {admin && (
        <>
          <section aria-labelledby="hours" className="mt-7"><h2 id="hours" className="mb-3 text-xl">Weekly hours</h2><HoursForm dentist={id} hours={must(hours) as WorkingHours[]} /></section>
          <section aria-labelledby="details" className="mt-12"><h2 id="details" className="mb-4 text-xl">Details</h2><DentistForm dentist={dentist} services={must(services) as Service[]} offered={(must(links) as DentistService[]).map((l) => l.service_id)} /></section>
        </>
      )}
      <section aria-labelledby="off" className="mt-12">
        <h2 id="off" className="text-xl">Time off</h2>
        <TimeOffList list={must(off) as TimeOff[]} zone={clinic} />
        <div className="panel mt-5 p-5"><TimeOffForm dentist={id} today={dayOf(new Date(), clinic.timezone)} /></div>
      </section>
    </div>
  );
}
