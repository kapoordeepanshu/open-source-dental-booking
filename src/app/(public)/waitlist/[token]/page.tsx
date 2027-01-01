import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { leaveWaitlistAction } from "@/app/(public)/actions";
import { OneStep } from "@/components/one-step";
import { readSignedId } from "@/lib/links";
import { must, serverDb } from "@/lib/supabase/server";
import type { WaitlistEntry } from "@/lib/types";

export const metadata: Metadata = { title: "Your place on the waitlist", robots: { index: false, follow: false } };

export default async function WaitlistPage({ params }: PageProps<"/waitlist/[token]">) {
  const { token } = await params;
  const id = readSignedId("waitlist", token);
  const entry = id ? (must(await serverDb().from("waitlist_details").select("*").eq("id", id)) as WaitlistEntry[])[0] : null;
  if (!entry) notFound();
  if (entry.status !== "waiting") {
    return <OneStep title="You're not on the waitlist" text={`We won't email you about ${entry.service_name} any more.`} link={{ href: "/book", label: "Book an appointment" }} />;
  }
  return <OneStep title={`Waiting for ${entry.service_name}`} text="Leave the waitlist if you no longer need this. You can join again at any time." action={leaveWaitlistAction.bind(null, token)} button="Leave the waitlist" />;
}
