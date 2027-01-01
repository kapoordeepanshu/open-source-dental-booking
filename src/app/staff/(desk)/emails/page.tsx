import type { Metadata } from "next";
import Link from "next/link";
import { EmailState } from "@/components/email-state";
import { requireStaff } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { EMAIL_NAMES } from "@/lib/email/templates";
import { env } from "@/lib/env";
import { must, userDb } from "@/lib/supabase/server";
import { showDateTime } from "@/lib/time";
import type { OutboxEmail } from "@/lib/types";

export const metadata: Metadata = { title: "Emails" };

export default async function EmailsPage({ searchParams }: PageProps<"/staff/emails">) {
  await requireStaff();
  const [clinic, { show }] = await Promise.all([getClinic(), searchParams]);
  const problems = show === "problems";
  let query = (await userDb()).from("email_outbox").select("*").order("created_at", { ascending: false }).limit(100);
  if (problems) query = query.in("status", ["failed", "bounced"]);
  const list = must(await query) as OutboxEmail[];
  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl tracking-tight">Emails</h1>
        <Link href={problems ? "/staff/emails" : "/staff/emails?show=problems"} className="btn">{problems ? "Show all" : "Show only problems"}</Link>
      </div>
      <p className="mt-2 text-soft">The last 100 messages to patients and the clinic. Open one to read it.</p>
      {!env().RESEND_API_KEY && <p className="mt-5 rounded-xl bg-wait-pale p-4 font-medium text-wait">Email isn&apos;t set up, so messages are only saved here. Add RESEND_API_KEY and EMAIL_FROM to start sending.</p>}
      {list.length === 0 ? <p className="mt-6 rounded-xl bg-mist p-6">{problems ? "Every email went out." : "No emails yet. They appear here after the first booking."}</p> : (
        <ul className="mt-5 divide-y divide-line border-y border-line">
          {list.map((e) => (
            <li key={e.id}>
              <Link href={`/staff/emails/${e.id}`} className="grid gap-x-5 gap-y-0.5 py-3 hover:bg-mist sm:grid-cols-[1fr_1.4fr_auto] sm:items-center sm:px-3">
                <span><span className="font-semibold">{EMAIL_NAMES[e.kind]}</span><span className="block text-sm text-soft">{showDateTime(e.created_at, clinic)}</span></span>
                <span className="truncate">{e.to_email}</span>
                <EmailState status={e.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
