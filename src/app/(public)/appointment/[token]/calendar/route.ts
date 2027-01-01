import { getClinic } from "@/lib/clinic";
import { appointmentUrl, readSignedId } from "@/lib/links";
import { calendarFile } from "@/lib/calendar";
import { must, serverDb } from "@/lib/supabase/server";
import type { Appointment } from "@/lib/types";

export async function GET(_: Request, { params }: RouteContext<"/appointment/[token]/calendar">) {
  const id = readSignedId("appointment", (await params).token);
  const found = id ? (must(await serverDb().from("appointment_details").select("*").eq("id", id)) as Appointment[])[0] : null;
  if (!found || !["pending", "confirmed"].includes(found.status)) return new Response("Not found", { status: 404 });
  return new Response(calendarFile(found, await getClinic(), appointmentUrl(found.id)), {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="appointment.ics"' },
  });
}
