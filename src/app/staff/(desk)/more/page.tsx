import { signOutAction } from "@/app/staff/actions";
import { MoreMenu } from "@/components/staff-nav";
import { requireStaff } from "@/lib/auth";

export default async function MorePage() {
  const staff = await requireStaff();
  return (
    <>
      <h1 className="mb-6 text-3xl tracking-tight">More</h1>
      <MoreMenu admin={staff.role === "admin"} person={staff.full_name || staff.email} signOut={signOutAction} />
    </>
  );
}
