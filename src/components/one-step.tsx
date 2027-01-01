"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert, Submit } from "@/components/ui";
import type { ActionResult } from "@/lib/types";

/** A page with one message and at most one thing to do. */
export function OneStep({
  title,
  text,
  action,
  button,
  link,
}: {
  title: string;
  text: string;
  action?: () => Promise<ActionResult>;
  button?: string;
  link?: { href: string; label: string };
}) {
  const [state, submit, pending] = useActionState(async () => (await action?.()) ?? {}, {} as ActionResult);
  return (
    <div className="wrap max-w-2xl pt-14">
      <h1 className="text-4xl tracking-tight">{title}</h1>
      <p className="mt-4 text-lg">{text}</p>
      {state.error && <div className="mt-6"><Alert>{state.error}</Alert></div>}
      {action && !state.error && (
        <form action={submit} className="mt-7">
          <Submit pending={pending} className="btn btn-main min-h-13 w-full text-lg sm:w-auto sm:px-8">{button}</Submit>
        </form>
      )}
      {link && <Link href={link.href} className="btn btn-main mt-7">{link.label}</Link>}
    </div>
  );
}
