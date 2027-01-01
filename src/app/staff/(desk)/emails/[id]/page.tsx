import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { retryEmailAction } from "@/app/staff/actions";
import { ActionButton } from "@/components/action-button";
import { EmailState } from "@/components/email-state";
import { requireStaff } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { renderEmail } from "@/lib/email/templates";
import { must, userDb } from "@/lib/supabase/server";
import { showDateTime } from "@/lib/time";
import type { OutboxEmail } from "@/lib/types";

export const metadata: Metadata = { title: "Email" };

export default async function EmailPage({ params }: PageProps<"/staff/emails/[id]">) {
  await requireStaff();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [clinic, found] = await Promise.all([getClinic(), (await userDb()).from("email_outbox").select("*").eq("id", id)]);
  const email = (must(found) as OutboxEmail[])[0];
  if (!email) notFound();
  const message = renderEmail(email, clinic);
  return (
    <div className="max-w-2xl">
      <Link href="/staff/emails" className="link inline-flex min-h-11 items-center">All emails</Link>
      <h1 className="text-2xl tracking-tight">{message.subject}</h1>
      <p className="mt-2">To <span className="break-all font-semibold">{email.to_email}</span>, {showDateTime(email.sent_at ?? email.created_at, clinic)}</p>
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <EmailState status={email.status} />
        {["failed", "bounced", "queued"].includes(email.status) && <ActionButton action={retryEmailAction.bind(null, email.id)}>Send again</ActionButton>}
      </div>
      {email.last_error && <p className="mt-3 rounded-lg bg-bad-pale p-4 text-bad">{email.last_error}</p>}
      {/* No scripts and no access to this page: it only shows the message. */}
      <iframe title="Email content" sandbox="allow-popups" srcDoc={message.html.replace("<head>", '<head><base target="_blank">')} className="mt-5 h-[46rem] w-full rounded-xl border border-line" />
    </div>
  );
}
