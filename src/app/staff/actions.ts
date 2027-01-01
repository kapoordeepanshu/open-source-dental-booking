"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { getStaff } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { deliver, sendDueEmails } from "@/lib/email/send";
import { layout } from "@/lib/email/templates";
import { env } from "@/lib/env";
import { explain } from "@/lib/messages";
import { LIMIT_MESSAGE, underLimit } from "@/lib/rate-limit";
import { must, serverDb, userDb } from "@/lib/supabase/server";
import { clinicMoment, isDay } from "@/lib/time";
import type { ActionResult } from "@/lib/types";
import { clinicSchema, dentistSchema, firstIssue, hoursSchema, serviceSchema, staffBookingSchema } from "@/lib/validation";

const SIGNED_OUT = { error: "You've been signed out. Sign in again to carry on." };
const ADMIN_ONLY = { error: "Only an admin can change this." };

/**
 * Runs one change as the signed-in person. Row-level security has the final
 * say; the checks here only give a clearer message.
 */
async function asStaff(work: (db: Awaited<ReturnType<typeof userDb>>) => Promise<ActionResult | void>, options: { admin?: boolean } = {}): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return SIGNED_OUT;
  if (options.admin && staff.role !== "admin") return ADMIN_ONLY;
  let result: ActionResult;
  try {
    result = (await work(await userDb())) ?? { ok: true };
  } catch (error) {
    return { error: explain(error) };
  }
  if (!result.error) {
    after(sendDueEmails);
    revalidatePath("/", "layout");
  }
  return result;
}

/** A change that touched no rows was blocked by row-level security, or the row has gone. */
function changed(rows: unknown[]) {
  if (rows.length === 0) throw new Error("not_allowed");
}

// Signing in and passwords

export async function signInAction(_: ActionResult, form: FormData): Promise<ActionResult> {
  const parsed = z.object({ email: z.email(), password: z.string().min(1) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Enter your email address and password." };
  if (!(await underLimit("sign-in", 20, 900))) return { error: LIMIT_MESSAGE };
  const db = await userDb();
  const { data, error } = await db.auth.signInWithPassword(parsed.data);
  if (error) return { error: error.code === "invalid_credentials" ? "That email address and password don't match." : explain(error) };
  const { data: member } = await db.from("staff_members").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (!member) {
    await db.auth.signOut();
    return { error: "This account isn't part of the clinic's team. Ask an admin to add you." };
  }
  redirect("/staff");
}

export async function signOutAction() {
  await (await userDb()).auth.signOut();
  redirect("/staff/login");
}

const passwordUrl = (type: "invite" | "recovery", hash: string) => `${env().APP_URL}/staff/set-password?${new URLSearchParams({ type, token_hash: hash })}`;

export async function forgotPasswordAction(_: ActionResult, form: FormData): Promise<ActionResult> {
  const parsed = z.email().safeParse(form.get("email"));
  if (!parsed.success) return { error: "Enter an email address such as name@example.com." };
  if (!(await underLimit("forgot-password", 5, 3600))) return { error: LIMIT_MESSAGE };
  const email = parsed.data;
  // After the response, so the time it takes can't reveal who has an account.
  after(async () => {
    const db = serverDb();
    const { data: member } = await db.from("staff_members").select("user_id").eq("email", email.toLowerCase()).maybeSingle();
    if (!member) return;
    const { data, error } = await db.auth.admin.generateLink({ type: "recovery", email });
    if (error) return console.error("Password link failed:", error.message);
    const url = passwordUrl("recovery", data.properties.hashed_token);
    const message = layout(
      {
        subject: "Choose a new password",
        heading: "Choose a new password",
        lines: ["Someone asked for a new password for your staff account. If it wasn't you, ignore this email and nothing changes."],
        buttons: [{ label: "Choose a new password", url }],
        small: "The link works once and expires soon.",
      },
      await getClinic(),
    );
    try {
      const sent = await deliver(email, message, data.properties.hashed_token);
      if (!sent) console.warn("Email isn't set up, so a password link was not sent. Run `npm run create-admin` to get one.");
    } catch (failure) {
      console.error("Password email failed:", failure instanceof Error ? failure.message : failure);
    }
  });
  return { ok: true, message: "If that address belongs to a team member, a link is on its way." };
}

export async function setPasswordAction(_: ActionResult, form: FormData): Promise<ActionResult> {
  const parsed = z
    .object({
      type: z.enum(["invite", "recovery"]),
      token_hash: z.string().min(1),
      password: z.string().min(10, "Use at least 10 characters.").max(72, "Use 72 characters or fewer."),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const db = await userDb();
  const { type, token_hash, password } = parsed.data;
  // The link is only used up here, when the form is sent. Email scanners that
  // open links would otherwise use it before the person does.
  const { data: current } = await db.auth.getUser();
  const retry = current.user && form.get("verified") === current.user.id;
  if (!retry) {
    const { error } = await db.auth.verifyOtp({ type, token_hash });
    if (error) return { error: "This link has expired or was already used. Ask for a new one." };
  }
  const { error } = await db.auth.updateUser({ password });
  if (error) {
    const { data } = await db.auth.getUser();
    return { error: error.message, message: data.user?.id };
  }
  redirect("/staff");
}

// Appointments

export async function setStatusAction(id: string, status: string): Promise<ActionResult> {
  return asStaff(async (db) => {
    changed(must(await db.from("appointments").update({ status }).eq("id", id).select("id")));
  });
}

export async function saveNoteAction(id: string, _: ActionResult, form: FormData): Promise<ActionResult> {
  return asStaff(async (db) => {
    const note = z.string().trim().max(2000).parse(form.get("staff_note"));
    changed(must(await db.from("appointments").update({ staff_note: note }).eq("id", id).select("id")));
    return { ok: true, message: "Note saved." };
  });
}

export async function staffRescheduleAction(id: string, dentist: string, start: string): Promise<ActionResult> {
  return asStaff(async (db) => {
    const values = z.object({ dentist: z.uuid(), start: z.iso.datetime({ offset: true }) }).parse({ dentist, start });
    changed(must(await db.from("appointments").update({ dentist_id: values.dentist, starts_at: values.start }).eq("id", id).select("id")));
  });
}

export async function staffBookAction(_: ActionResult, form: FormData): Promise<ActionResult> {
  const parsed = staffBookingSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const values = parsed.data;
  const { timezone } = await getClinic();
  let id = "";
  const result = await asStaff(async (db) => {
    const { data, error } = await db
      .from("appointments")
      .insert({
        service_id: values.service,
        dentist_id: values.dentist,
        starts_at: clinicMoment(values.date, values.time, timezone).toISOString(),
        status: "confirmed",
        source: "staff",
        patient_name: values.name,
        patient_email: values.email,
        patient_phone: values.phone,
        staff_note: values.note,
        request_id: values.request,
      })
      .select("id");
    if (error?.message.includes("appointments_request_id_key")) {
      // The button was pressed twice. The first press worked.
      id = (must(await db.from("appointments").select("id").eq("request_id", values.request)) as { id: string }[])[0].id;
    } else {
      id = (must({ data, error }) as { id: string }[])[0].id;
    }
  });
  if (result.error) return result;
  redirect(`/staff/appointments/${id}`);
}

export async function removeFromWaitlistAction(id: string): Promise<ActionResult> {
  return asStaff(async (db) => {
    changed(must(await db.from("waitlist_entries").update({ status: "removed" }).eq("id", id).select("id")));
  });
}

// Days off

export async function addTimeOffAction(_: ActionResult, form: FormData): Promise<ActionResult> {
  const { timezone } = await getClinic();
  return asStaff(async (db) => {
    const [from, to] = [form.get("from"), form.get("to")];
    if (!isDay(from) || !isDay(to)) return { error: "Choose the first and last day." };
    const allDay = form.get("all_day") === "on";
    const [startTime, endTime] = allDay ? ["00:00", "00:00"] : [String(form.get("start")), String(form.get("end"))];
    if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) return { error: "Choose a start and finish time, or tick all day." };
    const starts = clinicMoment(from, startTime, timezone);
    const ends = clinicMoment(allDay ? nextDay(to) : to, endTime, timezone);
    if (ends <= starts) return { error: "The end must be after the start." };
    const dentist = z.uuid().nullable().parse(form.get("dentist") || null);
    must(
      await db.from("time_off").insert({ dentist_id: dentist, starts_at: starts.toISOString(), ends_at: ends.toISOString(), reason: String(form.get("reason") ?? "").slice(0, 200) }).select("id"),
    );
    // Existing appointments stay, so say so.
    let query = db.from("appointments").select("id").in("status", ["pending", "confirmed"]).lt("starts_at", ends.toISOString()).gt("ends_at", starts.toISOString());
    if (dentist) query = query.eq("dentist_id", dentist);
    const clashes = must(await query).length;
    return {
      ok: true,
      message: clashes
        ? `Saved. ${clashes === 1 ? "1 appointment is" : `${clashes} appointments are`} already booked in that time. Move or cancel ${clashes === 1 ? "it" : "them"} from the day view.`
        : "Saved. Nobody can book in that time.",
    };
  });
}

const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export async function removeTimeOffAction(id: string): Promise<ActionResult> {
  return asStaff(async (db) => {
    changed(must(await db.from("time_off").delete().eq("id", id).select("id")));
  });
}

// Clinic set-up (admins)

export async function saveServiceAction(id: string | null, _: ActionResult, form: FormData): Promise<ActionResult> {
  const parsed = serviceSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  return asStaff(
    async (db) => {
      const table = db.from("services");
      changed(must(await (id ? table.update(parsed.data).eq("id", id) : table.insert(parsed.data)).select("id")));
      return { ok: true, message: id ? "Saved." : "Treatment added. Now choose who offers it, under Dentists." };
    },
    { admin: true },
  );
}

export async function addDentistAction(_: ActionResult, form: FormData): Promise<ActionResult> {
  const name = z.string().trim().min(2).max(120).safeParse(form.get("name"));
  if (!name.success) return { error: "Enter the dentist's name." };
  let id = "";
  const result = await asStaff(
    async (db) => {
      id = (must(await db.from("dentists").insert({ name: name.data }).select("id")) as { id: string }[])[0].id;
    },
    { admin: true },
  );
  if (result.error) return result;
  redirect(`/staff/dentists/${id}`);
}

export async function saveDentistAction(id: string, _: ActionResult, form: FormData): Promise<ActionResult> {
  const parsed = dentistSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const services = z.array(z.uuid()).safeParse(form.getAll("services"));
  if (!services.success) return { error: "Reload the page and try again." };
  return asStaff(
    async (db) => {
      changed(must(await db.from("dentists").update(parsed.data).eq("id", id).select("id")));
      const { error } = await db.rpc("set_dentist_services", { p_dentist_id: id, p_service_ids: services.data });
      if (error) throw error;
      return { ok: true, message: "Saved." };
    },
    { admin: true },
  );
}

export async function saveHoursAction(id: string, hours: unknown): Promise<ActionResult> {
  const parsed = hoursSchema.safeParse(hours);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  return asStaff(
    async (db) => {
      const { error } = await db.rpc("set_working_hours", { p_dentist_id: id, p_hours: parsed.data });
      if (error) throw error;
      return { ok: true, message: "Hours saved. Booked appointments haven't moved." };
    },
    { admin: true },
  );
}

export async function saveClinicAction(_: ActionResult, form: FormData): Promise<ActionResult> {
  const parsed = clinicSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const notify = z.union([z.literal(""), z.email()]).safeParse(String(form.get("notify_email") ?? "").trim());
  if (!notify.success) return { error: "Check the address for booking alerts." };
  return asStaff(
    async (db) => {
      changed(must(await db.from("clinic_settings").update(parsed.data).eq("id", true).select("id")));
      changed(must(await db.from("clinic_private_settings").update({ notify_email: notify.data }).eq("id", true).select("id")));
      return { ok: true, message: "Saved." };
    },
    { admin: true },
  );
}

export type InviteResult = ActionResult & { link?: string };

export async function inviteAction(_: InviteResult, form: FormData): Promise<InviteResult> {
  const parsed = z
    .object({ email: z.email().toLowerCase(), full_name: z.string().trim().min(2).max(120), role: z.enum(["admin", "staff"]) })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Enter a name and an email address." };
  let link = "";
  const result = await asStaff(
    async () => {
      const { email, full_name, role } = parsed.data;
      const admin = serverDb();
      // Checked first, because a second invitation would cancel the link in the first one.
      if (must(await admin.from("staff_members").select("user_id").eq("email", email)).length > 0) throw new Error("email_exists");
      const { data, error } = await admin.auth.admin.generateLink({ type: "invite", email });
      if (error) throw new Error(error.code === "email_exists" || error.message.includes("already") ? "email_exists" : error.message);
      must(await admin.from("staff_members").insert({ user_id: data.user.id, email, full_name, role }).select("user_id"));
      const url = passwordUrl("invite", data.properties.hashed_token);
      const clinic = await getClinic();
      const message = layout(
        {
          subject: `Join ${clinic.name} on the booking dashboard`,
          heading: `Welcome, ${full_name.split(" ")[0]}`,
          lines: [`You've been added to the team at ${clinic.name}. Choose a password to open the dashboard.`],
          buttons: [{ label: "Choose a password", url }],
          small: "The link works once and expires soon. If it stops working, use \"Forgot your password?\" on the sign-in page.",
        },
        clinic,
      );
      const sent = await deliver(email, message, data.properties.hashed_token).catch((failure) => {
        console.error("Invitation email failed:", failure);
        return null;
      });
      if (!sent) link = url;
      return { ok: true, message: sent ? `We've emailed ${email} a link to choose a password.` : `${full_name} is added, but no email was sent. Send them this link yourself:` };
    },
    { admin: true },
  );
  return link ? { ...result, link } : result;
}

export async function setRoleAction(userId: string, role: "admin" | "staff"): Promise<ActionResult> {
  return asStaff(
    async (db) => {
      changed(must(await db.from("staff_members").update({ role }).eq("user_id", userId).select("user_id")));
    },
    { admin: true },
  );
}

export async function removeStaffAction(userId: string): Promise<ActionResult> {
  return asStaff(
    async (db) => {
      // First as the admin, so the "at least one admin" rule is checked. Then
      // the account itself goes, which also ends that person's sessions.
      changed(must(await db.from("staff_members").delete().eq("user_id", userId).select("user_id")));
      const { error } = await serverDb().auth.admin.deleteUser(userId);
      // Access is already gone at this point; only the empty account is left over.
      if (error) console.error("Removed a team member, but their sign-in account is still in Supabase:", error.message);
    },
    { admin: true },
  );
}

export async function retryEmailAction(id: string): Promise<ActionResult> {
  return asStaff(async () => {
    must(
      await serverDb().from("email_outbox").update({ status: "queued", attempts: 0, send_key: crypto.randomUUID(), next_attempt_at: new Date().toISOString() }).eq("id", id).in("status", ["failed", "bounced", "queued"]).select("id"),
    );
    await sendDueEmails();
  });
}
