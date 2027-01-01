import { timingSafeEqual } from "node:crypto";
import { sendDueEmails } from "@/lib/email/send";
import { env } from "@/lib/env";
import { must, serverDb } from "@/lib/supabase/server";

export const maxDuration = 60;

// Queues reminders, closes old requests and sends due emails. Call it every few
// minutes with "Authorization: Bearer <CRON_SECRET>". Extra calls do no harm.
async function run(request: Request) {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${env().CRON_SECRET}`);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
    return Response.json({ error: "Not allowed" }, { status: 401 });
  }
  const done = must(await serverDb().rpc("run_maintenance")) as Record<string, number>;
  const emails = await sendDueEmails();
  return Response.json({ ...done, emails });
}

export { run as GET, run as POST };
