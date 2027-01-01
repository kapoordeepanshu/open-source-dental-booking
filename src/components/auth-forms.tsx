"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useActionState, useState } from "react";
import { forgotPasswordAction, setPasswordAction, signInAction } from "@/app/staff/actions";
import { Alert, Field, Submit, submitWith } from "@/components/ui";
import type { ActionResult } from "@/lib/types";

const empty: ActionResult = {};

export function AuthPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-mist px-5 py-10">
      <div className="panel w-full max-w-md p-7">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" width={36} height={36} />
        <h1 className="mb-6 mt-5 text-3xl tracking-tight">{title}</h1>
        {children}
      </div>
    </main>
  );
}

function PasswordField({ label, hint, autoComplete }: { label: string; hint?: string; autoComplete: string }) {
  const [shown, setShown] = useState(false);
  return (
    <Field label={label} hint={hint}>
      {(props) => (
        <div className="relative">
          <input {...props} name="password" type={shown ? "text" : "password"} autoComplete={autoComplete} required className="field pr-12" />
          <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-soft hover:text-ink">
            {shown ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
          </button>
        </div>
      )}
    </Field>
  );
}

export function SignInForm() {
  const [state, submit, pending] = useActionState(signInAction, empty);
  return (
    <form onSubmit={submitWith(submit)} className="space-y-5">
      <Field label="Email">{(props) => <input {...props} name="email" type="email" autoComplete="username" required className="field" />}</Field>
      <PasswordField label="Password" autoComplete="current-password" />
      {state.error && <Alert>{state.error}</Alert>}
      <Submit pending={pending} className="btn btn-main w-full">Sign in</Submit>
      <Link href="/staff/forgot-password" className="link inline-flex min-h-11 items-center">Forgot your password?</Link>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, submit, pending] = useActionState(forgotPasswordAction, empty);
  if (state.ok) return <Alert tone="good">{state.message}</Alert>;
  return (
    <form onSubmit={submitWith(submit)} className="space-y-5">
      <Field label="Email" hint="We'll send a link to choose a new password.">{(props) => <input {...props} name="email" type="email" autoComplete="username" required className="field" />}</Field>
      {state.error && <Alert>{state.error}</Alert>}
      <Submit pending={pending} className="btn btn-main w-full">Send the link</Submit>
      <Link href="/staff/login" className="link inline-flex min-h-11 items-center">Back to sign-in</Link>
    </form>
  );
}

export function SetPasswordForm({ type, token }: { type: string; token: string }) {
  const [state, submit, pending] = useActionState(setPasswordAction, empty);
  return (
    <form onSubmit={submitWith(submit)} className="space-y-5">
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="token_hash" value={token} />
      <input type="hidden" name="verified" value={state.error ? (state.message ?? "") : ""} />
      <PasswordField label="New password" hint="At least 10 characters." autoComplete="new-password" />
      {state.error && <Alert>{state.error}</Alert>}
      <Submit pending={pending} className="btn btn-main w-full">Save and open the dashboard</Submit>
      <Link href="/staff/forgot-password" className="link inline-flex min-h-11 items-center">Get a new link</Link>
    </form>
  );
}
