import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { userDb } from "@/lib/supabase/server";
import type { StaffMember } from "@/lib/types";

/** The signed-in staff member, or null. Checked with Supabase, not just read from the cookie. */
export const getStaff = cache(async (): Promise<StaffMember | null> => {
  const db = await userDb();
  const { data } = await db.auth.getUser();
  if (!data.user) return null;
  const { data: member } = await db.from("staff_members").select("*").eq("user_id", data.user.id).maybeSingle();
  return member as StaffMember | null;
});

export async function requireStaff() {
  const staff = await getStaff();
  if (!staff) redirect("/staff/login");
  return staff;
}

export async function requireAdmin() {
  const staff = await requireStaff();
  if (staff.role !== "admin") redirect("/staff");
  return staff;
}
