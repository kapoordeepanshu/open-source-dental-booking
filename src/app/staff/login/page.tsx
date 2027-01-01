import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPage, SignInForm } from "@/components/auth-forms";
import { getStaff } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await getStaff()) redirect("/staff");
  return <AuthPage title="Staff sign-in"><SignInForm /></AuthPage>;
}
