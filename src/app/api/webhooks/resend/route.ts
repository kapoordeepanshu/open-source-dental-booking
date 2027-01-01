import { Resend } from "resend";
import { env } from "@/lib/env";
import { must, serverDb } from "@/lib/supabase/server";

// Resend calls this when an email arrives or bounces, so staff can see which
// patients never got their confirmation.
export async function POST(request: Request) {
  const { RESEND_WEBHOOK_SECRET, RESEND_API_KEY } = env();
  if (!RESEND_WEBHOOK_SECRET) return Response.json({ error: "Webhook not set up" }, { status: 404 });
  const payload = await request.text();
  let event;
  try {
    event = new Resend(RESEND_API_KEY ?? "unused").webhooks.verify({
      payload,
      headers: {
        id: request.headers.get("svix-id") ?? "",
        timestamp: request.headers.get("svix-timestamp") ?? "",
        signature: request.headers.get("svix-signature") ?? "",
      },
      webhookSecret: RESEND_WEBHOOK_SECRET,
    });
  } catch {
    return Response.json({ error: "Bad signature" }, { status: 401 });
  }

  const db = serverDb();
  if (event.type === "email.delivered") {
    must(await db.from("email_outbox").update({ status: "delivered" }).eq("provider_id", event.data.email_id).eq("status", "sent").select("id"));
  } else if (event.type === "email.bounced" || event.type === "email.failed" || event.type === "email.complained") {
    const reason = { "email.bounced": "The address rejected the email", "email.failed": "The email could not be sent", "email.complained": "Marked as spam by the recipient" }[event.type];
    must(await db.from("email_outbox").update({ status: "bounced", last_error: reason }).eq("provider_id", event.data.email_id).select("id"));
  }
  return Response.json({ ok: true });
}
