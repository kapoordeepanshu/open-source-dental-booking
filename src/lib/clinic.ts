import "server-only";
import { cache } from "react";
import { must, publicDb, serverDb } from "@/lib/supabase/server";
import { addDays, dayOf } from "@/lib/time";
import type { Clinic, Dentist, DentistService, Service, Slot, WorkingHours } from "@/lib/types";

export const getClinic = cache(async () => must(await publicDb().from("clinic_settings").select("*").single()) as Clinic);

export const getServices = cache(
  async () => must(await publicDb().from("services").select("*").order("sort_order").order("name")) as Service[],
);

export const getDentists = cache(
  async () => must(await publicDb().from("dentists").select("*").order("sort_order").order("name")) as Dentist[],
);

export const getDentistServices = cache(
  async () => must(await publicDb().from("dentist_services").select("*")) as DentistService[],
);

/** Treatments that someone at the clinic offers. */
export async function getBookable() {
  const [services, dentists, links] = await Promise.all([getServices(), getDentists(), getDentistServices()]);
  const active = new Set(dentists.map((d) => d.id));
  const usable = links.filter((link) => active.has(link.dentist_id));
  const offered = new Set(usable.map((link) => link.service_id));
  return { services: services.filter((s) => offered.has(s.id)), dentists, links: usable };
}

export async function getSlots(options: { service: string; dentist?: string | null; from: string; to: string; ignore?: string }) {
  const result = await serverDb().rpc("free_slots", {
    p_service_id: options.service,
    p_dentist_id: options.dentist ?? null,
    p_from: options.from,
    p_to: options.to,
    p_ignore_appointment: options.ignore ?? null,
  });
  return must(result) as Slot[];
}

/** The next few free times for a treatment, one per moment. */
export async function getNextTimes(service: string, count: number) {
  const { timezone } = await getClinic();
  const today = dayOf(new Date(), timezone);
  for (const [start, end] of [[0, 6], [7, 27]]) {
    const slots = await getSlots({ service, from: addDays(today, start), to: addDays(today, end) });
    if (slots.length === 0) continue;
    // Spread them out: the first two times on each day.
    const perDay = new Map<string, number>();
    const picked: string[] = [];
    for (const time of new Set(slots.map((s) => s.starts_at))) {
      const day = dayOf(time, timezone);
      const used = perDay.get(day) ?? 0;
      if (used >= 2) continue;
      perDay.set(day, used + 1);
      picked.push(time);
      if (picked.length === count) break;
    }
    return picked;
  }
  return [];
}

/** When the clinic is open, per weekday: every active dentist's hours put together. */
export async function getOpeningHours() {
  const dentists = await getDentists();
  const rows = must(await serverDb().from("working_hours").select("dentist_id, weekday, start_time, end_time").order("start_time")) as WorkingHours[];
  const active = new Set(dentists.map((d) => d.id));
  return [1, 2, 3, 4, 5, 6, 0].map((weekday) => {
    const spans: { start: string; end: string }[] = [];
    for (const row of rows) {
      if (row.weekday !== weekday || !active.has(row.dentist_id)) continue;
      const last = spans.at(-1);
      if (last && row.start_time <= last.end) last.end = row.end_time > last.end ? row.end_time : last.end;
      else spans.push({ start: row.start_time, end: row.end_time });
    }
    return { weekday, spans };
  });
}
