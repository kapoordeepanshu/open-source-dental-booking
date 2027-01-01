"use client";

import { useActionState } from "react";
import { type FormState, waitlistAction } from "@/app/(public)/actions";
import { PatientFields } from "@/components/booking-flow";
import { Alert, Field, Submit, submitWith } from "@/components/ui";
import { addDays } from "@/lib/time";
import type { Dentist, Service } from "@/lib/types";

export function WaitlistForm({ service, dentist, today, lastDay }: { service: Service; dentist: Dentist | null; today: string; lastDay: string }) {
  const [state, submit, pending] = useActionState(waitlistAction, {} as FormState);
  if (state.ok) return <Alert tone="good">{state.message}</Alert>;
  const later = addDays(today, 14);
  return (
    <form onSubmit={submitWith(submit)} noValidate className="space-y-5">
      <p>
        We&apos;ll email you if a time for <strong>{service.name}</strong>
        {dentist ? ` with ${dentist.name}` : ""} opens up. The first person to claim it gets it.
      </p>
      <input type="hidden" name="service" value={service.id} />
      <input type="hidden" name="dentist" value={dentist?.id ?? ""} />
      <div className="grid gap-5 sm:grid-cols-3">
        <Field label="From" error={state.fields?.from}>
          {(props) => <input {...props} type="date" name="from" defaultValue={today} min={today} max={lastDay} className="field" />}
        </Field>
        <Field label="Until" error={state.fields?.to}>
          {(props) => <input {...props} type="date" name="to" defaultValue={later < lastDay ? later : lastDay} min={today} max={lastDay} className="field" />}
        </Field>
        <Field label="Time of day">
          {(props) => (
            <select {...props} name="part" className="field">
              <option value="any">Any time</option>
              <option value="morning">Before noon</option>
              <option value="afternoon">Noon or later</option>
            </select>
          )}
        </Field>
      </div>
      <PatientFields errors={state.fields} />
      {state.error && <Alert>{state.error}</Alert>}
      <Submit pending={pending} className="btn btn-main w-full sm:w-auto">
        Join the waitlist
      </Submit>
    </form>
  );
}
