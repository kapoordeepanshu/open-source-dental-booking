"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sendDueEmails } from "@/lib/email/send";
import { readSignedId, signId } from "@/lib/links";
import { explain } from "@/lib/messages";
import { LIMIT_MESSAGE, underLimit } from "@/lib/rate-limit";
import { must, serverDb } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";
import { bookingSchema, firstIssue, waitlistSchema } from "@/lib/validation";

export type FormState = ActionResult & { fields?: Record<string, string>; slotTaken?: boolean };

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const fields: Record<string, string> = {};
  for (const issue of issues) fields[String(issue.path[0])] ??= issue.message;
  return fields;
}

// People never see this field, so only a bot fills it in.
const isBot = (form: FormData) => Boolean(form.get("website"));

export async function bookAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = bookingSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Check the highlighted details and try again.", fields: fieldErrors(parsed.error.issues) };
  if (isBot(form)) return { error: "We couldn't book this. Please call the clinic." };
  if (!(await underLimit("book", 10, 3600))) return { error: LIMIT_MESSAGE };

  const { service, dentist, start, request, note, name, email, phone } = parsed.data;
  let token: string;
  try {
    const appointment = must(
      await serverDb().rpc("book_appointment", {
        p_service_id: service,
        p_dentist_id: dentist,
        p_starts_at: start,
        p_name: name,
        p_email: email,
        p_phone: phone,
        p_note: note,
        p_request_id: request,
      }),
    ) as { id: string };
    token = signId("appointment", appointment.id);
  } catch (error) {
    return { error: explain(error), slotTaken: String(error).includes("slot_taken") };
  }
  after(sendDueEmails);
  redirect(`/appointment/${token}?new=1`);
}

export async function waitlistAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = waitlistSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Check the highlighted details and try again.", fields: fieldErrors(parsed.error.issues) };
  if (isBot(form)) return { error: "We couldn't add you. Please call the clinic." };
  if (!(await underLimit("waitlist", 10, 3600))) return { error: LIMIT_MESSAGE };
  const { service, dentist, from, to, part, name, email, phone } = parsed.data;
  try {
    must(
      await serverDb().rpc("join_waitlist", {
        p_service_id: service,
        p_dentist_id: dentist,
        p_name: name,
        p_email: email,
        p_phone: phone,
        p_date_from: from,
        p_date_to: to,
        p_part_of_day: part,
      }),
    );
  } catch (error) {
    return { error: explain(error) };
  }
  after(sendDueEmails);
  return { ok: true, message: `You're on the waitlist. We've emailed ${email}, and we'll write again when a time opens up.` };
}

async function change(token: string, fn: string, args: Record<string, unknown>): Promise<ActionResult> {
  const id = readSignedId("appointment", token);
  if (!id) return { error: "This link isn't valid." };
  try {
    must(await serverDb().rpc(fn, { p_appointment_id: id, ...args }));
  } catch (error) {
    return { error: explain(error) };
  }
  after(sendDueEmails);
  revalidatePath(`/appointment/${token}`);
  return { ok: true };
}

export async function cancelAction(token: string) {
  return change(token, "cancel_appointment", {});
}

export async function confirmAttendanceAction(token: string) {
  return change(token, "confirm_attendance", {});
}

export async function rescheduleAction(token: string, dentist: string | null, start: string): Promise<ActionResult> {
  const parsed = bookingSchema.pick({ dentist: true, start: true }).safeParse({ dentist, start });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  return change(token, "reschedule_appointment", { p_dentist_id: parsed.data.dentist, p_starts_at: parsed.data.start });
}

export async function claimAction(token: string): Promise<ActionResult> {
  const id = readSignedId("offer", token);
  if (!id) return { error: "This link isn't valid." };
  let next: string;
  try {
    const appointment = must(await serverDb().rpc("claim_offer", { p_offer_id: id })) as { id: string };
    next = signId("appointment", appointment.id);
  } catch (error) {
    if (String(error).includes("slot_taken")) return { error: "Someone else claimed this time first. You're still on the waitlist, and we'll email you about the next one." };
    return { error: explain(error) };
  }
  after(sendDueEmails);
  redirect(`/appointment/${next}?new=1`);
}

export async function leaveWaitlistAction(token: string): Promise<ActionResult> {
  const id = readSignedId("waitlist", token);
  if (!id) return { error: "This link isn't valid." };
  const { error } = await serverDb().rpc("leave_waitlist", { p_entry_id: id });
  if (error) return { error: explain(error) };
  revalidatePath(`/waitlist/${token}`);
  return { ok: true };
}
