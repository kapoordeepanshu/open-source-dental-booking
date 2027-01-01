import { z } from "zod";
import { getSlots } from "@/lib/clinic";
import { readSignedId } from "@/lib/links";
import { addDays, isDay } from "@/lib/time";

const query = z.object({
  service: z.uuid(),
  dentist: z.uuid().optional(),
  from: z.string().refine(isDay),
  // When someone is moving an appointment, their current time counts as free.
  appointment: z.string().optional(),
});

export async function GET(request: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const { service, dentist, from, appointment } = parsed.data;
  const ignore = (appointment && readSignedId("appointment", appointment)) || undefined;
  const slots = await getSlots({ service, dentist, from, to: addDays(from, 6), ignore });
  return Response.json(slots, { headers: { "cache-control": "no-store" } });
}
