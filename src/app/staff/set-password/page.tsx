import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPage, SetPasswordForm } from "@/components/auth-forms";

export const metadata: Metadata = { title: "Choose a password" };

export default async function SetPasswordPage({ searchParams }: PageProps<"/staff/set-password">) {
  const { type, token_hash: token } = await searchParams;
  if ((type !== "invite" && type !== "recovery") || typeof token !== "string") redirect("/staff/login");
  return <AuthPage title="Choose a password"><SetPasswordForm type={type} token={token} /></AuthPage>;
}
