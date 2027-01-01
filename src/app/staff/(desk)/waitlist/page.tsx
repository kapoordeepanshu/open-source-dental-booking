import type { Metadata } from "next";
import { removeFromWaitlistAction } from "@/app/staff/actions";
import { ActionButton } from "@/components/action-button";
import { requireStaff } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { must, userDb } from "@/lib/supabase/server";
import { showDate } from "@/lib/time";
import type { WaitlistEntry } from "@/lib/types";

export const metadata: Metadata = { title: "Waitlist" };

const PARTS = { any: "any time", morning: "before noon", afternoon: "noon or later" };

export default async function WaitlistPage() {
  await requireStaff();
  const [clinic, result] = await Promise.all([
    getClinic(),
    (await userDb()).from("waitlist_details").select("*").eq("status", "waiting").order("created_at").limit(200),
  ]);
  const list = must(result) as WaitlistEntry[];
  return (
    <>
      <h1 className="text-3xl tracking-tight">Waitlist</h1>
      <p className="mt-2 max-w-prose text-soft">When an appointment is cancelled, moved or declined, everyone here who matches gets an email. The first to claim the time gets it.</p>
      {list.length === 0 ? <p className="mt-6 rounded-xl bg-mist p-6">Nobody is waiting. Patients can join from the booking page.</p> : (
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {list.map((w) => (
            <li key={w.id} className="grid gap-x-6 gap-y-2 py-4 md:grid-cols-[1fr_1.3fr_auto] md:items-center">
              <div className="min-w-0"><p className="font-semibold">{w.patient_name}</p><p className="truncate text-sm text-soft">{w.patient_phone || w.patient_email}</p></div>
              <div>
                <p>{w.service_name} with {w.dentist_name ?? "anyone"}</p>
                <p className="text-sm text-soft">{showDate(w.date_from, clinic)} to {showDate(w.date_to, clinic)}, {PARTS[w.part_of_day]}. {w.offers === 0 ? "No offers yet." : w.offers === 1 ? "Offered 1 time." : `Offered ${w.offers} times.`}</p>
              </div>
              <ActionButton action={removeFromWaitlistAction.bind(null, w.id)} confirm="Remove them?" label={`Remove ${w.patient_name} from the waitlist`}>Remove</ActionButton>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
