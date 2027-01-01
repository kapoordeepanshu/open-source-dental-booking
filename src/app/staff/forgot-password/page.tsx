import type { Metadata } from "next";
import { AuthPage, ForgotPasswordForm } from "@/components/auth-forms";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return <AuthPage title="Forgot your password?"><ForgotPasswordForm /></AuthPage>;
}
