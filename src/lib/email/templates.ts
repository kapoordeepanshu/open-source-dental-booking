import "server-only";
import { env } from "@/lib/env";
import { appointmentUrl, leaveWaitlistUrl, offerUrl } from "@/lib/links";
import { showDate, showDay, showTime } from "@/lib/time";
import type { Clinic, OutboxEmail } from "@/lib/types";

export type Message = { subject: string; html: string; text: string };

type Content = {
  subject: string;
  heading: string;
  lines: string[];
  facts?: [string, string][];
  buttons?: { label: string; url: string }[];
  small?: string;
};

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function layout(content: Content, clinic: Pick<Clinic, "name" | "phone" | "email" | "address">): Message {
  const contact = [clinic.address, clinic.phone, clinic.email].filter(Boolean);
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(content.subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f2f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#14203b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#ffffff;border-radius:12px">
<tr><td style="padding:28px 28px 0;font-size:15px;font-weight:600;color:#2347c5">${escape(clinic.name)}</td></tr>
<tr><td style="padding:12px 28px 0"><h1 style="margin:0;font-size:24px;line-height:1.25">${escape(content.heading)}</h1></td></tr>
<tr><td style="padding:12px 28px 0;font-size:16px;line-height:1.55">${content.lines.map((line) => `<p style="margin:0 0 12px">${escape(line)}</p>`).join("")}</td></tr>
${content.facts ? `<tr><td style="padding:4px 28px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #d5dce6">${content.facts
    .map(([label, value]) => `<tr><td style="padding:10px 12px 10px 0;border-bottom:1px solid #d5dce6;font-size:14px;color:#51607a;width:30%">${escape(label)}</td><td style="padding:10px 0;border-bottom:1px solid #d5dce6;font-size:16px;font-weight:600">${escape(value)}</td></tr>`)
    .join("")}</table></td></tr>` : ""}
${(content.buttons ?? [])
    .map((button, i) => `<tr><td style="padding:12px 28px 0"><a href="${escape(button.url)}" style="display:block;padding:14px 20px;border-radius:8px;text-align:center;font-size:16px;font-weight:600;text-decoration:none;${i === 0 ? "background:#2347c5;color:#ffffff" : "border:1px solid #b9c4d6;color:#14203b"}">${escape(button.label)}</a></td></tr>`)
    .join("")}
<tr><td style="padding:20px 28px 28px;font-size:14px;line-height:1.5;color:#51607a">${content.small ? `<p style="margin:0 0 12px">${escape(content.small)}</p>` : ""}${contact.map(escape).join("<br>")}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    content.heading,
    "",
    ...content.lines,
    ...(content.facts ? ["", ...content.facts.map(([label, value]) => `${label}: ${value}`)] : []),
    ...(content.buttons ?? []).flatMap((button) => ["", `${button.label}:`, button.url]),
    ...(content.small ? ["", content.small] : []),
    "",
    clinic.name,
    ...contact,
  ].join("\n");
  return { subject: content.subject, html, text };
}

/** Turns a queued email into its subject, HTML and plain text. */
export function renderEmail(email: Pick<OutboxEmail, "kind" | "appointment_id" | "payload">, clinic: Clinic): Message {
  const p = email.payload;
  const when = p.starts_at ? `${showDay(p.starts_at, clinic)} at ${showTime(p.starts_at, clinic)}` : "";
  const first = (p.patient_name ?? "").split(" ")[0];
  const facts: [string, string][] = [["When", when], ["Treatment", p.service], ["With", p.dentist]];
  const withPatient: [string, string][] = [["Patient", p.patient_name], ...facts];
  const manage = email.appointment_id ? appointmentUrl(email.appointment_id) : "";
  const staffPage = { label: "Open in the dashboard", url: `${env().APP_URL}/staff/appointments/${email.appointment_id}` };
  const change = { label: "Change or cancel", url: manage };
  const waiting = p.status === "pending";

  const content = ((): Content => {
    switch (email.kind) {
      case "booking_confirmed":
        return {
          subject: `Booked: ${when}`,
          heading: `You're booked in, ${first}`,
          lines: ["Your appointment is confirmed. We'll remind you before the day."],
          facts,
          buttons: [change],
          small: "If you can't make it, please tell us early so someone else can have the time.",
        };
      case "booking_requested":
        return {
          subject: `Request received: ${when}`,
          heading: `We have your request, ${first}`,
          lines: ["The clinic checks this treatment before confirming it. The time is held for you, and we'll email you once it's confirmed."],
          facts,
          buttons: [change],
        };
      case "booking_rescheduled":
        return {
          subject: waiting ? `New time requested: ${when}` : `New time: ${when}`,
          heading: waiting ? "We have your new time" : "Your appointment has moved",
          lines: [waiting ? "The time is held for you. We'll email you once the clinic confirms it." : "This is your new time. The old one is no longer booked."],
          facts,
          buttons: [change],
        };
      case "booking_cancelled":
        return {
          subject: `Cancelled: ${when}`,
          heading: "Your appointment is cancelled",
          lines: ["You don't need to do anything else. You can book again whenever you're ready."],
          facts,
          buttons: [{ label: "Book another time", url: `${env().APP_URL}/book` }],
        };
      case "booking_declined":
        return {
          subject: `Not available: ${when}`,
          heading: "We can't offer you this time",
          lines: [`The clinic couldn't confirm your request, ${first}. Please choose another time, or contact us and we'll help you find one.`],
          facts,
          buttons: [{ label: "Choose another time", url: `${env().APP_URL}/book` }],
        };
      case "booking_reminder":
        return {
          subject: `Reminder: ${when}`,
          heading: `See you soon, ${first}`,
          lines: ["Can you still make your appointment?"],
          facts,
          buttons: [
            { label: "Yes, I'll be there", url: `${manage}?do=confirm` },
            { label: "Choose a different time", url: `${manage}?do=reschedule` },
            { label: "Cancel my appointment", url: `${manage}?do=cancel` },
          ],
        };
      case "waitlist_joined":
        return {
          subject: `You're on the waitlist for ${p.service}`,
          heading: `You're on the waitlist, ${first}`,
          lines: [
            `If a time opens up for ${p.service} between ${showDate(p.date_from, clinic)} and ${showDate(p.date_to, clinic)}, we'll email you straight away.`,
            "The first person to claim a time gets it, so it helps to be quick.",
          ],
          buttons: [{ label: "Leave the waitlist", url: leaveWaitlistUrl(p.waitlist_entry_id) }],
        };
      case "waitlist_offer":
        return {
          subject: `A time has opened up: ${when}`,
          heading: `A time has opened up, ${first}`,
          lines: ["Someone cancelled. The first person to claim this time gets it."],
          facts,
          buttons: [{ label: "Claim this time", url: offerUrl(p.offer_id) }],
          small: `If it doesn't suit you, do nothing and you'll stay on the waitlist. To leave it, open ${leaveWaitlistUrl(p.waitlist_entry_id)}`,
        };
      case "staff_new_booking":
        return {
          subject: waiting ? `Approve: ${p.patient_name}, ${when}` : `New booking: ${p.patient_name}, ${when}`,
          heading: waiting ? "A request needs your answer" : "New online booking",
          lines: [waiting ? "The time is held until you confirm or decline it." : "It's already confirmed with the patient."],
          facts: withPatient,
          buttons: [staffPage],
        };
      case "staff_rescheduled":
        return {
          subject: `Moved: ${p.patient_name}, ${when}`,
          heading: "A patient moved their appointment",
          lines: [waiting ? "The new time needs your approval." : "The new time is confirmed."],
          facts: withPatient,
          buttons: [staffPage],
        };
      case "staff_cancelled":
        return {
          subject: `Cancelled: ${p.patient_name}, ${when}`,
          heading: "A patient cancelled",
          lines: ["Anyone on the waitlist who matches this time has been emailed."],
          facts: withPatient,
          buttons: [staffPage],
        };
      default:
        throw new Error(`Unknown email kind: ${email.kind}`);
    }
  })();
  return layout(content, clinic);
}

export const EMAIL_NAMES: Record<string, string> = {
  booking_confirmed: "Confirmation",
  booking_requested: "Request received",
  booking_rescheduled: "New time",
  booking_cancelled: "Cancellation",
  booking_declined: "Declined",
  booking_reminder: "Reminder",
  waitlist_joined: "Waitlist joined",
  waitlist_offer: "Waitlist offer",
  staff_new_booking: "To clinic: booking",
  staff_rescheduled: "To clinic: new time",
  staff_cancelled: "To clinic: cancellation",
};
