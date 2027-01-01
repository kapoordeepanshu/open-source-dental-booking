import type { Metadata } from "next";
import { ServiceForm } from "@/components/setup-forms";
import { requireStaff } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { must, userDb } from "@/lib/supabase/server";
import { showMinutes, showPrice } from "@/lib/time";
import type { Service } from "@/lib/types";

export const metadata: Metadata = { title: "Treatments" };

export default async function ServicesPage() {
  const staff = await requireStaff();
  const [clinic, result] = await Promise.all([getClinic(), (await userDb()).from("services").select("*").order("sort_order").order("name")]);
  const services = must(result) as Service[];
  const admin = staff.role === "admin";
  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl tracking-tight">Treatments</h1>
      <p className="mt-2 text-soft">What patients can book, how long it takes and whether you check it first.{!admin && " Ask an admin to make changes."}</p>
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {services.map((s) => {
          const row = (
            <>
              <span className="min-w-0 flex-1"><span className="font-semibold">{s.name}</span><span className="block text-sm text-soft">{showMinutes(s.duration_minutes)}{s.buffer_minutes > 0 && ` plus ${s.buffer_minutes} min to clean up`}, {showPrice(s.price_cents, clinic)}</span></span>
              <span className="text-right text-sm font-medium">{!s.active ? <span className="text-soft">Hidden from patients</span> : s.requires_approval ? <span className="text-wait">Needs approval</span> : <span className="text-good">Confirmed instantly</span>}</span>
            </>
          );
          return (
            <li key={s.id}>
              {admin ? <details><summary className="flex min-h-16 items-center gap-4 py-3 hover:bg-mist sm:px-3">{row}<span className="link">Edit</span></summary><div className="pb-7 pt-3 sm:px-3"><ServiceForm service={s} currency={clinic.currency} /></div></details> : <div className="flex min-h-16 items-center gap-4 py-3">{row}</div>}
            </li>
          );
        })}
      </ul>
      {admin && <details className="panel mt-6 p-5" open={services.length === 0}><summary className="min-h-8 text-lg font-bold">Add a treatment</summary><div className="mt-5"><ServiceForm service={null} currency={clinic.currency} /></div></details>}
    </div>
  );
}
