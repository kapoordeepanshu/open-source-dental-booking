"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { addDays, dayOf, minutesOf, showDate, showTime, type Zone } from "@/lib/time";
import type { Slot } from "@/lib/types";

type Props = {
  service: string;
  dentist: string | null;
  zone: Zone;
  today: string;
  lastDay: string;
  value: string | null;
  onChange: (start: string | null) => void;
  /** Set when moving an existing appointment. */
  appointment?: string;
  /** Changing this number loads the times again. */
  refresh?: number;
};

const PARTS = [
  { name: "Morning", test: (m: number) => m < 720 },
  { name: "Afternoon", test: (m: number) => m >= 720 && m < 1020 },
  { name: "Evening", test: (m: number) => m >= 1020 },
];

export function SlotPicker({ service, dentist, zone, today, lastDay, value, onChange, appointment, refresh = 0 }: Props) {
  const [week, setWeek] = useState(() => {
    if (!value) return today;
    const days = (Date.parse(dayOf(value, zone.timezone)) - Date.parse(today)) / 86_400_000;
    return addDays(today, Math.max(0, Math.floor(days / 7) * 7));
  });
  const [day, setDay] = useState<string | null>(value ? dayOf(value, zone.timezone) : null);
  const [retry, setRetry] = useState(0);
  const key = [service, dentist, week, appointment, refresh, retry].join("|");
  const [loaded, setLoaded] = useState<{ key: string; slots: Slot[] | null }>({ key: "", slots: null });
  const loading = loaded.key !== key;

  useEffect(() => {
    const abort = new AbortController();
    const query = new URLSearchParams({ service, from: week });
    if (dentist) query.set("dentist", dentist);
    if (appointment) query.set("appointment", appointment);
    fetch(`/api/slots?${query}`, { signal: abort.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("failed"))))
      .then((slots: Slot[]) => setLoaded({ key, slots }))
      .catch(() => {
        if (!abort.signal.aborted) setLoaded({ key, slots: null });
      });
    return () => abort.abort();
  }, [key, service, dentist, week, appointment]);

  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const byDay = new Map<string, string[]>(days.map((d) => [d, []]));
  for (const start of new Set((loaded.slots ?? []).map((s) => s.starts_at))) byDay.get(dayOf(start, zone.timezone))?.push(start);
  const shown = day && byDay.get(day)?.length ? day : (days.find((d) => byDay.get(d)!.length > 0) ?? null);
  const times = shown && !loading ? byDay.get(shown)! : [];

  const move = (weeks: number) => {
    setWeek(addDays(week, weeks * 7));
    setDay(null);
    onChange(null);
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold" aria-live="polite">
          {showDate(days[0], zone, { day: "numeric", month: "short" })} to {showDate(days[6], zone, { day: "numeric", month: "short" })}
        </p>
        <div className="flex gap-2">
          <button type="button" className="btn size-11 p-0" onClick={() => move(-1)} disabled={week <= today} aria-label="Earlier week">
            <ChevronLeft aria-hidden className="size-5" />
          </button>
          <button type="button" className="btn size-11 p-0" onClick={() => move(1)} disabled={addDays(week, 7) > lastDay} aria-label="Later week">
            <ChevronRight aria-hidden className="size-5" />
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1 sm:gap-2" role="group" aria-label="Day">
        {days.map((d) => {
          const free = byDay.get(d)!.length;
          const on = d === shown && !loading;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={`${showDate(d, zone, { weekday: "long", day: "numeric", month: "long" })}, ${loading ? "loading" : free ? `${free} free times` : "nothing free"}`}
              disabled={loading || free === 0}
              onClick={() => {
                setDay(d);
                onChange(null);
              }}
              className={`flex min-h-16 flex-col items-center justify-center rounded-lg border transition-colors ${
                on ? "border-mark bg-mark text-white" : free && !loading ? "border-edge hover:bg-mist" : "border-transparent bg-mist text-soft"
              }`}
            >
              <span className="text-sm">{showDate(d, zone, { weekday: "short" })}</span>
              <span className={`text-lg font-bold tabular-nums leading-tight ${!loading && !free ? "line-through decoration-1" : ""}`}>{Number(d.slice(8))}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-5 min-h-56">
        {loading ? (
          <div aria-label="Loading times" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {Array.from({ length: 10 }, (_, i) => (
              <div key={i} className="h-11 animate-pulse rounded-lg bg-mist" />
            ))}
          </div>
        ) : loaded.slots === null ? (
          <div className="rounded-lg bg-bad-pale p-4 text-bad">
            <p className="font-medium">The times didn&apos;t load. Check your connection.</p>
            <button type="button" className="btn mt-3" onClick={() => setRetry(retry + 1)}>
              Try again
            </button>
          </div>
        ) : times.length === 0 ? (
          <p className="rounded-lg bg-mist p-4">Nothing is free this week. Try a later week, or join the waitlist below.</p>
        ) : (
          PARTS.map(({ name, test }) => {
            const list = times.filter((t) => test(minutesOf(t, zone.timezone)));
            if (list.length === 0) return null;
            return (
              <div key={name} role="group" aria-label={name} className="mb-4">
                <p className="mb-2 text-sm font-semibold text-soft">{name}</p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {list.map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={same(t, value)}
                      onClick={() => onChange(t)}
                      className={`min-h-11 rounded-lg border font-semibold tabular-nums transition-colors ${
                        same(t, value) ? "border-mark bg-mark text-white" : "border-edge hover:border-mark hover:bg-mark-pale"
                      }`}
                    >
                      {showTime(t, zone)}
                    </button>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

const same = (a: string, b: string | null) => b !== null && Date.parse(a) === Date.parse(b);
