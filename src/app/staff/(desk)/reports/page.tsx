import type { Metadata } from "next";
import Link from "next/link";
import { OutcomeChart, type Week } from "@/components/outcome-chart";
import { requireStaff } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { must, userDb } from "@/lib/supabase/server";
import { addDays, dayOf, showDate } from "@/lib/time";

export const metadata: Metadata = { title: "Reports" };

type Report = {
  total: number; completed: number; no_show: number; cancelled: number; refilled: number; from_waitlist: number;
  weeks: Week[];
  dentists: { name: string; total: number; completed: number; no_show: number; cancelled: number }[];
};
const RANGES = { "4": "4 weeks", "8": "8 weeks", "26": "6 months" };

const percent = (part: number, whole: number) => (whole === 0 ? "0%" : `${Math.round((part / whole) * 100)}%`);

export default async function ReportsPage({ searchParams }: PageProps<"/staff/reports">) {
  await requireStaff();
  const [clinic, query] = await Promise.all([getClinic(), searchParams]);
  const range = typeof query.weeks === "string" && query.weeks in RANGES ? query.weeks : "8";
  const today = dayOf(new Date(), clinic.timezone);
  const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const from = addDays(monday, -7 * (Number(range) - 1));
  const report = must(await (await userDb()).rpc("clinic_report", { p_from: from, p_to: today })) as Report;
  const seen = report.completed + report.no_show;
  const facts = [
    { label: "Didn't turn up", value: percent(report.no_show, seen), note: `${report.no_show} of ${seen} appointments that went ahead` },
    { label: "Cancelled", value: percent(report.cancelled, report.total), note: `${report.cancelled} of ${report.total} booked` },
    { label: "Cancelled times filled again", value: percent(report.refilled, report.cancelled), note: `${report.refilled} of ${report.cancelled} cancelled` },
    { label: "Booked from the waitlist", value: String(report.from_waitlist), note: "appointments claimed from an offer" },
  ];
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl tracking-tight">Reports</h1>
          <p className="mt-1 text-soft">{showDate(from, clinic)} to {showDate(today, clinic)}</p>
        </div>
        <nav aria-label="Period" className="flex rounded-lg border border-edge p-0.5">
          {Object.entries(RANGES).map(([key, label]) => (
            <Link key={key} href={`/staff/reports?weeks=${key}`} aria-current={key === range ? "page" : undefined} className="flex min-h-11 items-center rounded-md px-3 font-medium hover:bg-mist aria-[current]:bg-mark aria-[current]:text-white">{label}</Link>
          ))}
        </nav>
      </div>
      <dl className="mt-7 grid gap-x-8 gap-y-6 border-y border-line py-6 sm:grid-cols-2 xl:grid-cols-4">
        {facts.map((f) => <div key={f.label} className="flex flex-col"><dt className="font-semibold">{f.label}</dt><dd className="text-4xl font-bold tracking-tight">{f.value}</dd><dd className="text-sm text-soft">{f.note}</dd></div>)}
      </dl>
      <section aria-labelledby="weeks" className="mt-9">
        <h2 id="weeks" className="text-xl">What happened to each week&apos;s appointments</h2>
        {report.total === 0 ? <p className="mt-4 rounded-xl bg-mist p-6">There were no appointments in this period.</p> : (
          <OutcomeChart weeks={report.weeks} labels={report.weeks.map((w) => showDate(w.week, clinic, { day: "numeric", month: "short" }))} />
        )}
      </section>
      {report.dentists.length > 0 && (
        <section aria-labelledby="by-dentist" className="mt-10">
          <h2 id="by-dentist" className="text-xl">By dentist</h2>
          <div className="mt-3 overflow-x-auto" role="region" aria-labelledby="by-dentist" tabIndex={0}>
            <table className="w-full min-w-[30rem] text-left tabular-nums">
              <thead><tr className="border-b border-edge text-sm text-soft"><th className="py-2 font-medium">Dentist</th>{["Booked", "Completed", "No-shows", "Cancelled"].map((h) => <th key={h} className="py-2 text-right font-medium">{h}</th>)}</tr></thead>
              <tbody>{report.dentists.map((d) => <tr key={d.name} className="border-b border-line"><th className="py-3 font-semibold">{d.name}</th>{[d.total, d.completed, d.no_show, d.cancelled].map((n, i) => <td key={i} className="py-3 text-right">{n}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
