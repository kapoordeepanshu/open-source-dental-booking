"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setStatusAction } from "@/app/staff/actions";
import { Alert } from "@/components/ui";
import { showDateTime, type Zone } from "@/lib/time";
import type { Appointment } from "@/lib/types";

export function RequestList({ requests, zone }: { requests: Appointment[]; zone: Zone }) {
  const [all, setAll] = useState(false);
  const shown = all ? requests : requests.slice(0, 3);
  return (
    <section aria-labelledby="requests" className="mt-6 rounded-xl bg-wait-pale p-4 sm:p-5">
      <h2 id="requests" className="text-lg">{requests.length === 1 ? "1 request needs an answer" : `${requests.length} requests need an answer`}</h2>
      <ul className="mt-3 divide-y divide-[#ecd9ab]">{shown.map((r) => <Request key={r.id} request={r} zone={zone} />)}</ul>
      {requests.length > 3 && (
        <button type="button" className="mt-2 min-h-11 font-semibold underline underline-offset-3" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${requests.length}`}</button>
      )}
    </section>
  );
}

function Request({ request: r, zone }: { request: Appointment; zone: Zone }) {
  const [pending, begin] = useTransition();
  const [error, setError] = useState<string>();
  const answer = (status: string) => begin(async () => setError((await setStatusAction(r.id, status)).error));
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/staff/appointments/${r.id}`} className="font-semibold underline decoration-1 underline-offset-3">{r.patient_name}</Link>
          <p>{r.service_name} with {r.dentist_name}, {showDateTime(r.starts_at, zone)}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-main" disabled={pending} onClick={() => answer("confirmed")}>Confirm<span className="sr-only"> {r.patient_name}</span></button>
          <button type="button" className="btn" disabled={pending} onClick={() => answer("declined")}>Decline<span className="sr-only"> {r.patient_name}</span></button>
        </div>
      </div>
      {error && <div className="mt-2"><Alert>{error}</Alert></div>}
    </li>
  );
}
