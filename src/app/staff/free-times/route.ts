import { z } from "zod";
import { getStaff } from "@/lib/auth";
import { must, userDb } from "@/lib/supabase/server";
import { isDay } from "@/lib/time";

const query = z.object({ service: z.uuid(), dentist: z.uuid(), day: z.string().refine(isDay), ignore: z.uuid().optional() });

/** One dentist's free times on one day. Staff can book without the notice patients have to give. */
export async function GET(request: Request) {
  if (!(await getStaff())) return Response.json({ error: "Signed out" }, { status: 401 });
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const { service, dentist, day, ignore } = parsed.data;
  const slots = must(
    await (await userDb()).rpc("free_slots", { p_service_id: service, p_dentist_id: dentist, p_from: day, p_to: day, p_ignore_appointment: ignore ?? null, p_notice_minutes: 0 }),
  ) as { starts_at: string }[];
  return Response.json(slots.map((s) => s.starts_at), { headers: { "cache-control": "no-store" } });
}
