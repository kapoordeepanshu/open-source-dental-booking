"use client";

import { Check, CircleAlert, Clock, LoaderCircle, UserX, X } from "lucide-react";
import { type ComponentProps, type FormEvent, type ReactNode, startTransition, useEffect, useId, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { AppointmentStatus } from "@/lib/types";

/**
 * Sends a form to a server action and keeps what was typed. React empties a
 * form after its action runs, which would lose everything on an error.
 */
export const submitWith = (send: (form: FormData) => void) => (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  startTransition(() => send(form));
};

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (props: { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined }) => ReactNode;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        {label}
      </label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": note ? `${id}-note` : undefined })}
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? "font-medium text-bad" : "text-soft"}`}>
          {note}
        </p>
      )}
    </div>
  );
}

export function Alert({ children, tone = "bad" }: { children: ReactNode; tone?: "bad" | "good" | "wait" }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tone === "bad") ref.current?.scrollIntoView({ block: "nearest" });
  }, [tone, children]);
  const colours = { bad: "bg-bad-pale text-bad", good: "bg-good-pale text-good", wait: "bg-wait-pale text-wait" }[tone];
  const Icon = { bad: CircleAlert, good: Check, wait: Clock }[tone];
  return (
    <div ref={ref} role={tone === "bad" ? "alert" : "status"} className={`flex gap-2.5 rounded-lg px-4 py-3 font-medium ${colours}`}>
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

/** A submit button that shows when its form is working. */
export function Submit({ children, className = "btn btn-main", pending, ...props }: ComponentProps<"button"> & { pending?: boolean }) {
  const status = useFormStatus();
  const busy = pending || status.pending;
  return (
    <button type="submit" className={className} disabled={busy} aria-busy={busy} {...props}>
      {busy && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

const STATUS = {
  pending: { label: "Needs approval", look: "bg-wait-pale text-wait", Icon: Clock },
  confirmed: { label: "Confirmed", look: "bg-mark-pale text-mark-deep", Icon: Check },
  completed: { label: "Completed", look: "bg-good-pale text-good", Icon: Check },
  no_show: { label: "No-show", look: "bg-bad-pale text-bad", Icon: UserX },
  cancelled: { label: "Cancelled", look: "bg-mist text-soft", Icon: X },
  declined: { label: "Declined", look: "bg-mist text-soft", Icon: X },
} satisfies Record<AppointmentStatus, unknown>;

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  const { label, look, Icon } = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-semibold ${look}`}>
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  );
}
