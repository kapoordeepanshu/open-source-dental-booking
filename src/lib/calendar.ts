import type { Appointment, Clinic } from "@/lib/types";

const stamp = (value: string | Date) => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");
const escape = (value: string) => value.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

// Calendar files allow 75 bytes per line; longer lines continue after a space.
function fold(line: string) {
  const parts: string[] = [];
  let current = "";
  for (const character of line) {
    if (Buffer.byteLength(current + character) > 73) {
      parts.push(current);
      current = "";
    }
    current += character;
  }
  return [...parts, current].join("\r\n ");
}

export function calendarFile(
  appointment: Pick<Appointment, "id" | "starts_at" | "ends_at" | "service_name" | "dentist_name" | "status">,
  clinic: Pick<Clinic, "name" | "address" | "phone">,
  url: string,
) {
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Open Source Dental Booking//EN",
      "BEGIN:VEVENT",
      `UID:${appointment.id}@dental-booking`,
      `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(appointment.starts_at)}`,
      `DTEND:${stamp(appointment.ends_at)}`,
      `SUMMARY:${escape(`${appointment.service_name} at ${clinic.name}`)}`,
      `LOCATION:${escape(clinic.address)}`,
      `DESCRIPTION:${escape(`With ${appointment.dentist_name}.\nChange or cancel: ${url}`)}`,
      `STATUS:${appointment.status === "pending" ? "TENTATIVE" : "CONFIRMED"}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .map(fold)
      .join("\r\n") + "\r\n"
  );
}
