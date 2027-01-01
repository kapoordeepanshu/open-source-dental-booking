import { Check, Clock, UserX } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/ui";
import { minutesOf, showTime, type Zone } from "@/lib/time";
import type { Appointment, Dentist, TimeOff, WorkingHours } from "@/lib/types";

type Props = {
  appointments: Appointment[];
  dentists: Dentist[];
  hours: WorkingHours[];
  off: TimeOff[];
  zone: Zone;
  now: string | null;
  dayStart: string;
};

const PX = 1.5; // pixels per minute
const clock = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

const LOOK: Record<string, string> = {
  pending: "border-dashed border-wait bg-wait-pale",
  confirmed: "border-mark bg-mark-pale",
  completed: "border-good bg-good-pale",
  no_show: "border-bad bg-bad-pale",
};

export function DaySchedule({ appointments, dentists, hours, off, zone, now, dayStart }: Props) {
  // Dentists who have left still show on days when they had appointments.
  const columns = [...dentists.map((d) => ({ id: d.id, name: d.name }))];
  for (const a of appointments) if (!columns.some((c) => c.id === a.dentist_id)) columns.push({ id: a.dentist_id, name: a.dentist_name });

  const at = (value: string) => (Date.parse(value) < Date.parse(dayStart) ? 0 : Math.round((Date.parse(value) - Date.parse(dayStart)) / 60_000) >= 1440 ? 1440 : minutesOf(value, zone.timezone));
  const edges = [...hours.flatMap((h) => [clock(h.start_time), clock(h.end_time)]), ...appointments.flatMap((a) => [at(a.starts_at), at(a.ends_at)])];
  if (edges.length === 0) {
    return <p className="mt-8 rounded-xl bg-mist p-6 text-lg">Nobody works on this day and nothing is booked. Set working hours under Dentists and hours.</p>;
  }
  const first = Math.floor(Math.min(...edges) / 60) * 60;
  const last = Math.ceil(Math.max(...edges) / 60) * 60;
  const marks = Array.from({ length: (last - first) / 60 + 1 }, (_, i) => first + i * 60);
  const top = (minutes: number) => (minutes - first) * PX;
  const nowAt = now ? minutesOf(now, zone.timezone) : -1;
  const label = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

  return (
    <>
      {/* Wide screens: one column for each dentist */}
      <div className="mt-6 hidden overflow-x-auto md:block">
        <div className="min-w-fit" style={{ display: "grid", gridTemplateColumns: `3.5rem repeat(${columns.length}, minmax(11rem, 1fr))` }}>
          <div />
          {columns.map((c) => <h2 key={c.id} className="truncate border-b border-line px-2 pb-2 text-base">{c.name}</h2>)}
          <div className="relative" style={{ height: top(last) + 24 }} aria-hidden>
            {marks.map((m) => <span key={m} className="absolute right-2.5 -translate-y-1/2 text-sm tabular-nums text-soft" style={{ top: top(m) + 10 }}>{label(m)}</span>)}
          </div>
          {columns.map((c) => {
            const shifts = hours.filter((h) => h.dentist_id === c.id);
            const away = off.filter((o) => o.dentist_id === null || o.dentist_id === c.id);
            return (
              <div key={c.id} className="relative mt-2.5 border-l border-line bg-mist" style={{ height: top(last) }}>
                {shifts.map((s) => <div key={s.start_time} className="absolute inset-x-0 bg-white" style={{ top: top(clock(s.start_time)), height: (clock(s.end_time) - clock(s.start_time)) * PX }} />)}
                {marks.map((m) => <div key={m} className="absolute inset-x-0 border-t border-line" style={{ top: top(m) }} />)}
                {away.map((o) => {
                  const [from, to] = [Math.max(at(o.starts_at), first), Math.min(at(o.ends_at), last)];
                  return to > from && (
                    <div key={o.id} className="absolute inset-x-0 bg-[repeating-linear-gradient(135deg,#e7ecf3_0_6px,#f2f5f9_6px_12px)] p-2 text-sm font-medium text-soft" style={{ top: top(from), height: (to - from) * PX }}>
                      {o.reason || (o.dentist_id ? "Away" : "Clinic closed")}
                    </div>
                  );
                })}
                <ul>
                  {appointments.filter((a) => a.dentist_id === c.id).map((a) => {
                    const height = a.duration_minutes * PX;
                    return (
                      <li key={a.id} className="absolute inset-x-1" style={{ top: top(at(a.starts_at)) + 1, height: (Date.parse(a.ends_at) - Date.parse(a.starts_at)) / 60_000 * PX - 2 }}>
                        <Link href={`/staff/appointments/${a.id}`} className={`block h-full overflow-hidden rounded-md border-l-4 px-2 py-0.5 leading-tight transition-shadow hover:shadow-[0_0_0_1.5px_var(--color-ink)] ${LOOK[a.status]}`}>
                          <span className="flex items-center gap-1.5 font-semibold">
                            <span className="truncate">{a.patient_name}</span>
                            <Mark appointment={a} />
                          </span>
                          <span className="block truncate text-sm"><span className="tabular-nums">{showTime(a.starts_at, zone)}</span> {a.service_name}</span>
                          {height >= 80 && a.patient_phone && <span className="block truncate text-sm text-soft">{a.patient_phone}</span>}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                {nowAt >= first && nowAt <= last && <div className="pointer-events-none absolute inset-x-0 border-t-2 border-bad" style={{ top: top(nowAt) }} />}
              </div>
            );
          })}
        </div>
      </div>

      {/* Phones: one list in time order */}
      <div className="mt-6 md:hidden">
        {off.map((o) => <p key={o.id} className="mb-2 rounded-lg bg-mist px-4 py-3">{columns.find((c) => c.id === o.dentist_id)?.name ?? "The clinic"}: {o.reason || "away"}</p>)}
        {appointments.length === 0 ? (
          <p className="rounded-xl bg-mist p-5">Nothing is booked on this day.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {appointments.map((a) => (
              <li key={a.id}>
                <Link href={`/staff/appointments/${a.id}`} className="grid grid-cols-[3.75rem_1fr] gap-x-3 py-3.5">
                  <span className="font-bold tabular-nums">{showTime(a.starts_at, zone)}</span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-semibold">{a.patient_name}</span>{a.status !== "confirmed" && <StatusBadge status={a.status} />}{a.status === "confirmed" && <Mark appointment={a} />}</span>
                    <span className="block text-soft">{a.service_name}, {a.dentist_name}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function Mark({ appointment: a }: { appointment: Appointment }) {
  const look = "size-4 shrink-0";
  if (a.status === "pending") return <Clock aria-label="Needs approval" className={`${look} text-wait`} />;
  if (a.status === "completed") return <Check aria-label="Completed" className={`${look} text-good`} />;
  if (a.status === "no_show") return <UserX aria-label="No-show" className={`${look} text-bad`} />;
  if (a.attendance_confirmed_at) return <Check aria-label="Patient says they're coming" className={`${look} text-mark`} />;
  return null;
}
