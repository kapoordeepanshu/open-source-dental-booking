import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { claimAction } from "@/app/(public)/actions";
import { OneStep } from "@/components/one-step";
import { getClinic, getDentists } from "@/lib/clinic";
import { readSignedId, signId } from "@/lib/links";
import { must, serverDb } from "@/lib/supabase/server";
import { dayOf, showDay, showMinutes, showTime } from "@/lib/time";
import type { Slot, WaitlistEntry } from "@/lib/types";

export const metadata: Metadata = { title: "A time has opened up", robots: { index: false, follow: false } };

export default async function OfferPage({ params }: PageProps<"/offer/[token]">) {
  const { token } = await params;
  const id = readSignedId("offer", token);
  if (!id) notFound();
  const db = serverDb();
  const offer = (must(await db.from("slot_offers").select("*").eq("id", id)) as { waitlist_entry_id: string; dentist_id: string; starts_at: string; appointment_id: string | null }[])[0];
  if (!offer) notFound();
  const [clinic, dentists, entries] = await Promise.all([
    getClinic(),
    getDentists(),
    db.from("waitlist_details").select("*").eq("id", offer.waitlist_entry_id),
  ]);
  const entry = (must(entries) as WaitlistEntry[])[0];
  const day = dayOf(offer.starts_at, clinic.timezone);
  const free = must(
    await db.rpc("free_slots", {
      p_service_id: entry.service_id, p_dentist_id: offer.dentist_id, p_from: day, p_to: day,
      p_ignore_appointment: null, p_notice_minutes: clinic.waitlist_notice_minutes,
    }),
  ) as Slot[];
  const open = entry.status === "waiting" && free.some((s) => Date.parse(s.starts_at) === Date.parse(offer.starts_at));
  const when = `${showDay(offer.starts_at, clinic)} at ${showTime(offer.starts_at, clinic)}`;
  const dentist = dentists.find((d) => d.id === offer.dentist_id)?.name;

  if (offer.appointment_id) {
    return <OneStep title="You claimed this time" text={`${when}. Open your appointment to see the details or change it.`} link={{ href: `/appointment/${signId("appointment", offer.appointment_id)}`, label: "Open my appointment" }} />;
  }
  if (!open) {
    return (
      <OneStep
        title="This time has gone"
        text={entry.status === "waiting" ? `Someone else took ${when}. You're still on the waitlist, and we'll email you about the next one.` : "You're no longer on the waitlist for this treatment."}
        link={{ href: `/book?service=${entry.service_id}`, label: "See other times" }}
      />
    );
  }
  const { duration_minutes: duration } = must(await db.from("services").select("duration_minutes").eq("id", entry.service_id).single()) as { duration_minutes: number };
  return (
    <OneStep
      title={when}
      text={`${entry.service_name}, ${showMinutes(duration)}${dentist ? `, with ${dentist}` : ""}. The first person to claim this time gets it.`}
      action={claimAction.bind(null, token)}
      button="Claim this time"
    />
  );
}
