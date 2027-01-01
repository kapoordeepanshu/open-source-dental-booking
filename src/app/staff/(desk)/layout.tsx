import { signOutAction } from "@/app/staff/actions";
import { StaffNav } from "@/components/staff-nav";
import { requireStaff } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { must, userDb } from "@/lib/supabase/server";

export default async function DeskLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  const [clinic, db] = await Promise.all([getClinic(), userDb()]);
  const requests = must(await db.from("appointments").select("id").eq("status", "pending").gt("starts_at", new Date().toISOString())).length;
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <a href="#main" className="btn absolute left-4 top-2 z-50 -translate-y-20 focus:translate-y-0">Skip to content</a>
      <StaffNav clinic={clinic.name} person={staff.full_name || staff.email} admin={staff.role === "admin"} requests={requests} signOut={signOutAction} />
      <main id="main" className="min-w-0 px-5 pb-28 pt-6 sm:px-8 lg:pb-12 lg:pt-8">{children}</main>
    </div>
  );
}
