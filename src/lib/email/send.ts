import "server-only";
import { Resend } from "resend";
import { getClinic } from "@/lib/clinic";
import { type Message, renderEmail } from "@/lib/email/templates";
import { env } from "@/lib/env";
import { must, serverDb } from "@/lib/supabase/server";
import type { OutboxEmail } from "@/lib/types";

const MAX_ATTEMPTS = 8;

/** Sends one email now. Returns the provider's id, or null when email is not set up. */
export async function deliver(to: string, message: Message, idempotencyKey: string) {
  const { RESEND_API_KEY, EMAIL_FROM } = env();
  if (!RESEND_API_KEY) return null;
  const { data, error } = await new Resend(RESEND_API_KEY).emails.send(
    { from: EMAIL_FROM!, to, subject: message.subject, html: message.html, text: message.text },
    // If a retry follows a send that did go through, Resend ignores the second one.
    { idempotencyKey },
  );
  if (error) throw new Error(error.message);
  return data.id;
}

/** Sends everything that is due. Safe to run from several places at once. */
export async function sendDueEmails() {
  const db = serverDb();
  let sent = 0;
  for (let round = 0; round < 10; round++) {
    const batch = must(await db.rpc("claim_emails", { p_limit: 10 })) as OutboxEmail[];
    if (batch.length === 0) break;
    const clinic = await getClinic();
    for (const email of batch) {
      let update: Record<string, unknown>;
      try {
        const id = await deliver(email.to_email, renderEmail(email, clinic), email.send_key);
        update = { status: id ? "sent" : "logged", provider_id: id, sent_at: new Date().toISOString(), last_error: null };
        sent++;
      } catch (error) {
        const wait = 2 ** email.attempts * 60_000;
        update = {
          status: email.attempts >= MAX_ATTEMPTS ? "failed" : "queued",
          next_attempt_at: new Date(Date.now() + wait).toISOString(),
          last_error: error instanceof Error ? error.message : String(error),
        };
        console.error(`Email ${email.id} (${email.kind}) was not sent:`, update.last_error);
      }
      must(await db.from("email_outbox").update(update).eq("id", email.id).select("id"));
    }
  }
  return sent;
}
