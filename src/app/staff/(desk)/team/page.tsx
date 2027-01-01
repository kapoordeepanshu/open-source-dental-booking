import type { Metadata } from "next";
import { removeStaffAction, setRoleAction } from "@/app/staff/actions";
import { ActionButton } from "@/components/action-button";
import { InviteForm } from "@/components/setup-forms";
import { requireAdmin } from "@/lib/auth";
import { must, userDb } from "@/lib/supabase/server";
import type { StaffMember } from "@/lib/types";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const me = await requireAdmin();
  const team = must(await (await userDb()).from("staff_members").select("*").order("created_at")) as StaffMember[];
  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl tracking-tight">Team</h1>
      <p className="mt-2 text-soft">People who can sign in to this dashboard. Dentists only need an account if they use it themselves.</p>
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {team.map((m) => (
          <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="min-w-0"><p className="font-semibold">{m.full_name || m.email}{m.user_id === me.user_id && " (you)"}</p><p className="truncate text-sm text-soft">{m.role === "admin" ? "Admin" : "Staff"}, {m.email}</p></div>
            {m.user_id !== me.user_id && (
              <div className="flex flex-wrap gap-2">
                <ActionButton action={setRoleAction.bind(null, m.user_id, m.role === "admin" ? "staff" : "admin")}>{m.role === "admin" ? "Make staff" : "Make admin"}</ActionButton>
                <ActionButton action={removeStaffAction.bind(null, m.user_id)} confirm={`Remove ${m.full_name || m.email}?`} className="btn btn-bad">Remove</ActionButton>
              </div>
            )}
          </li>
        ))}
      </ul>
      <InviteForm />
    </div>
  );
}
