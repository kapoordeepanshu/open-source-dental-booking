"use client";

import { useState } from "react";

export type Week = { week: string; kept: number; refilled: number; cancelled: number; no_show: number };

const SERIES = [
  { key: "kept", label: "Went ahead or still booked", colour: "#2347c5" },
  { key: "refilled", label: "Cancelled, then filled again", colour: "#2e9e83" },
  { key: "cancelled", label: "Cancelled, left empty", colour: "#e39a2d" },
  { key: "no_show", label: "No-show", colour: "#c2413b" },
] as const;

/** Stacked bars per week. Point at a bar or tab to it for the numbers; the table below has them all. */
export function OutcomeChart({ weeks, labels }: { weeks: Week[]; labels: string[] }) {
  const [active, setActive] = useState<number | null>(null);
  const totals = weeks.map((w) => SERIES.reduce((sum, s) => sum + w[s.key], 0));
  const highest = Math.max(...totals, 1);
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].find((s) => highest / s <= 5) ?? 2000;
  const top = Math.ceil(highest / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const every = Math.ceil(weeks.length / 9);

  return (
    <div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
        {SERIES.map((s) => <li key={s.key} className="flex items-center gap-2 text-sm"><span aria-hidden className="size-3 rounded-xs" style={{ background: s.colour }} />{s.label}</li>)}
      </ul>
      <div className="mt-5 grid grid-cols-[2rem_1fr]" role="group" aria-label="Appointments per week, by outcome">
        <div aria-hidden className="relative h-64">{ticks.map((t) => <span key={t} className="absolute right-2 translate-y-1/2 text-sm tabular-nums text-soft" style={{ bottom: `${(t / top) * 100}%` }}>{t}</span>)}</div>
        <div className="relative h-64">
          {ticks.map((t) => <div key={t} aria-hidden className={`absolute inset-x-0 border-t ${t === 0 ? "border-edge" : "border-line"}`} style={{ bottom: `${(t / top) * 100}%` }} />)}
          <div className="absolute inset-0 flex">
            {weeks.map((w, i) => (
              <button
                key={w.week}
                type="button"
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                aria-label={`Week of ${labels[i]}: ${SERIES.map((s) => `${s.label} ${w[s.key]}`).join(", ")}`}
                className={`relative flex h-full flex-1 flex-col-reverse items-center gap-0.5 ${active === i ? "bg-mist/80" : ""}`}
              >
                {SERIES.filter((s) => w[s.key] > 0).map((s, n, list) => (
                  <span key={s.key} className={`relative w-3/5 max-w-10 ${n === list.length - 1 ? "rounded-t-sm" : ""}`} style={{ background: s.colour, height: `calc(${(w[s.key] / top) * 100}% - 2px)`, minHeight: 2 }} />
                ))}
              </button>
            ))}
          </div>
          {active !== null && (
            <div className="pointer-events-none absolute top-0 z-10 w-60 rounded-lg border border-edge bg-white p-3 text-sm shadow-lg" style={active < weeks.length / 2 ? { left: `${((active + 1) / weeks.length) * 100}%` } : { right: `${((weeks.length - active) / weeks.length) * 100}%` }}>
              <p className="font-semibold">Week of {labels[active]}</p>
              {SERIES.map((s) => <p key={s.key} className="mt-1 flex items-center gap-2"><span className="size-2.5 rounded-xs" style={{ background: s.colour }} /><span className="flex-1">{s.label}</span><span className="font-semibold tabular-nums">{weeks[active][s.key]}</span></p>)}
            </div>
          )}
        </div>
        <div />
        <div aria-hidden className="flex pt-2 text-sm text-soft">{labels.map((l, i) => <span key={l} className="relative h-5 flex-1"><span className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap ${i % (every * 2) ? "max-sm:hidden" : ""}`}>{i % every === 0 ? l : ""}</span></span>)}</div>
      </div>
      <details className="mt-4">
        <summary className="link inline-flex min-h-11 items-center">Show the numbers</summary>
        <div className="overflow-x-auto" role="region" aria-label="Appointments by week" tabIndex={0}>
          <table className="w-full min-w-[34rem] text-left text-sm tabular-nums">
            <thead><tr className="border-b border-edge"><th className="py-2 font-semibold">Week of</th>{SERIES.map((s) => <th key={s.key} className="py-2 pl-3 text-right font-semibold">{s.label}</th>)}</tr></thead>
            <tbody>{weeks.map((w, i) => <tr key={w.week} className="border-b border-line"><th className="py-2 font-medium">{labels[i]}</th>{SERIES.map((s) => <td key={s.key} className="py-2 text-right">{w[s.key]}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
