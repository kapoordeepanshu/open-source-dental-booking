import type { Metadata } from "next";
import { ClinicForm } from "@/components/setup-forms";
import { requireAdmin } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { must, userDb } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Clinic settings" };

export default async function SettingsPage() {
  await requireAdmin();
  const [clinic, hidden] = await Promise.all([getClinic(), (await userDb()).from("clinic_private_settings").select("notify_email").single()]);
  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl tracking-tight">Clinic settings</h1>
      <ClinicForm clinic={clinic} notifyEmail={(must(hidden) as { notify_email: string }).notify_email} />
    </div>
  );
}
