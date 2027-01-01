"use client";

import { useEffect, useState } from "react";
import { Field } from "@/components/ui";
import { minutesOf, showTime, type Zone } from "@/lib/time";

const asClock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Date and time for staff: suggests free times, but lets them type any other. */
export function TimeField({ service, dentist, zone, day, onDay, time, onTime, ignore }: {
  service: string;
  dentist: string;
  zone: Zone;
  day: string;
  onDay: (day: string) => void;
  time: string;
  onTime: (time: string) => void;
  ignore?: string;
}) {
  const key = [service, dentist, day].join("|");
  const [loaded, setLoaded] = useState<{ key: string; times: string[] | null }>({ key: "", times: [] });
  useEffect(() => {
    if (!day || !dentist) return;
    const abort = new AbortController();
    fetch(`/staff/free-times?${new URLSearchParams({ service, dentist, day, ...(ignore ? { ignore } : {}) })}`, { signal: abort.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((times) => setLoaded({ key, times }))
      .catch(() => abort.signal.aborted || setLoaded({ key, times: null }));
    return () => abort.abort();
  }, [key, service, dentist, day, ignore]);

  const ready = loaded.key === key;
  const free = (ready && loaded.times) || [];
  const unusual = ready && loaded.times && /^\d{2}:\d{2}$/.test(time) && !free.some((t) => asClock(minutesOf(t, zone.timezone)) === time);

  return (
    <div>
      <div className="grid grid-cols-2 gap-5">
        <Field label="Date">{(props) => <input {...props} type="date" name="date" value={day} onChange={(e) => onDay(e.target.value)} required className="field" />}</Field>
        <Field label="Time">{(props) => <input {...props} type="time" name="time" value={time} onChange={(e) => onTime(e.target.value)} required className="field" />}</Field>
      </div>
      <div className="mt-3 flex min-h-11 flex-wrap gap-2" aria-busy={!ready}>
        {!ready ? <p className="text-soft">Checking free times...</p>
          : loaded.times === null ? <p className="text-bad">Free times didn&apos;t load. You can still type a time.</p>
          : free.length === 0 ? <p className="text-soft">No free times in working hours on this day.</p>
          : free.map((t) => {
              const value = asClock(minutesOf(t, zone.timezone));
              return <button key={t} type="button" aria-pressed={value === time} onClick={() => onTime(value)} className={`min-h-11 rounded-lg border px-3 font-semibold tabular-nums ${value === time ? "border-mark bg-mark text-white" : "border-edge hover:bg-mark-pale"}`}>{showTime(t, zone)}</button>;
            })}
      </div>
      {unusual && <p role="status" className="mt-3 rounded-lg bg-wait-pale px-4 py-3 font-medium text-wait">This time is outside the free times, for example after hours or on a day off. You can still save it, unless it overlaps another appointment.</p>}
    </div>
  );
}
