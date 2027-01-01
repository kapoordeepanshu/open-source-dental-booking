import { Plus, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { StatusBadge } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { must, userDb } from "@/lib/supabase/server";
import { showDateTime } from "@/lib/time";
import type { Appointment } from "@/lib/types";

export const metadata: Metadata = { title: "Appointments" };

const PAGE = 25;
const VIEWS = { upcoming: "Upcoming", requests: "Needs approval", past: "Past", closed: "Cancelled" } as const;
type View = keyof typeof VIEWS;

export default async function AppointmentsPage({ searchParams }: PageProps<"/staff/appointments">) {
  await requireStaff();
  const [clinic, query] = await Promise.all([getClinic(), searchParams]);
  const view: View = typeof query.view === "string" && query.view in VIEWS ? (query.view as View) : "upcoming";
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const now = new Date().toISOString();

  let request = (await userDb()).from("appointment_details").select("*", { count: "exact" });
  // With a search, look everywhere: the caller rarely knows which list they're on.
  if (search) {
    // Commas, quotes and brackets have a meaning in this filter, so they go.
    const like = `"*${search.replace(/[",()\\*%]/g, " ").trim()}*"`;
    request = request.or(`patient_name.ilike.${like},patient_email.ilike.${like},patient_phone.ilike.${like}`).order("starts_at", { ascending: false });
  } else if (view === "closed") request = request.in("status", ["cancelled", "declined"]).order("starts_at", { ascending: false });
  else if (view === "past") request = request.in("status", ["confirmed", "completed", "no_show"]).lt("starts_at", now).order("starts_at", { ascending: false });
  else request = request.in("status", view === "requests" ? ["pending"] : ["pending", "confirmed"]).gte("starts_at", now).order("starts_at");

  const result = await request.range((page - 1) * PAGE, page * PAGE - 1);
  const list = must(result) as Appointment[];
  const total = result.count ?? list.length;
  const href = (to: number) => `/staff/appointments?${new URLSearchParams({ ...(search ? { q: search } : { view }), page: String(to) })}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl tracking-tight">Appointments</h1>
        <Link href="/staff/appointments/new" className="btn btn-main"><Plus aria-hidden className="size-4.5" />Add appointment</Link>
      </div>
      <form className="relative mt-5 max-w-md" role="search">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-3 size-5 text-soft" />
        <input name="q" type="search" defaultValue={search} placeholder="Name, email or phone" aria-label="Search all appointments" className="field pl-10" />
      </form>
      {search ? (
        <p className="mt-5">{total === 1 ? "1 appointment matches" : `${total} appointments match`} &ldquo;{search}&rdquo;. <Link href="/staff/appointments" className="link">Clear search</Link></p>
      ) : (
        <nav aria-label="Lists" className="-mx-5 mt-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
          <ul className="flex gap-1 border-b border-line">
            {Object.entries(VIEWS).map(([key, label]) => (
              <li key={key}><Link href={`/staff/appointments?view=${key}`} aria-current={key === view ? "page" : undefined} className="flex min-h-11 items-center whitespace-nowrap border-b-3 border-transparent px-3 font-medium text-soft hover:text-ink aria-[current]:border-mark aria-[current]:font-bold aria-[current]:text-ink">{label}</Link></li>
            ))}
          </ul>
        </nav>
      )}
      {list.length === 0 ? (
        <p className="mt-6 rounded-xl bg-mist p-6">{search ? "Check the spelling, or try part of the name or number." : "Nothing here at the moment."}</p>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((a) => (
            <li key={a.id}>
              <Link href={`/staff/appointments/${a.id}`} className="grid gap-x-6 gap-y-1 py-4 hover:bg-mist sm:px-3 md:grid-cols-[11rem_1fr_1fr_9.5rem] md:items-center">
                <span className="font-semibold tabular-nums">{showDateTime(a.starts_at, clinic)}</span>
                <span className="min-w-0"><span className="block font-semibold">{a.patient_name}</span><span className="block truncate text-sm text-soft">{a.patient_phone || a.patient_email}</span></span>
                <span><span className="block">{a.service_name}</span><span className="block text-sm text-soft">{a.dentist_name}</span></span>
                <span><StatusBadge status={a.status} /></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {total > PAGE && (
        <nav aria-label="Pages" className="mt-6 flex items-center gap-4">
          {page > 1 && <Link className="btn" href={href(page - 1)}>Previous</Link>}
          <span>Page {page} of {Math.ceil(total / PAGE)}</span>
          {page * PAGE < total && <Link className="btn" href={href(page + 1)}>Next</Link>}
        </nav>
      )}
    </>
  );
}
