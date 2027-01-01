"use client";

import { useActionState, useState } from "react";
import { staffBookAction } from "@/app/staff/actions";
import { TimeField } from "@/components/time-field";
import { Alert, Field, Submit, submitWith } from "@/components/ui";
import { showMinutes, type Zone } from "@/lib/time";
import type { ActionResult, Dentist, DentistService, Service } from "@/lib/types";

export function StaffBookingForm({ services, dentists, links, zone, day: firstDay, request }: { services: Service[]; dentists: Dentist[]; links: DentistService[]; zone: Zone; day: string; request: string }) {
  const [state, submit, pending] = useActionState(staffBookAction, {} as ActionResult);
  const [service, setService] = useState(services[0].id);
  const who = (id: string) => dentists.filter((d) => links.some((l) => l.dentist_id === d.id && l.service_id === id));
  const [dentist, setDentist] = useState(() => who(services[0].id)[0].id);
  const [day, setDay] = useState(firstDay);
  const [time, setTime] = useState("");
  return (
    <form onSubmit={submitWith(submit)} className="mt-7 space-y-6">
      <input type="hidden" name="request" value={request} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Treatment">
          {(props) => (
            <select {...props} name="service" className="field" value={service} onChange={(e) => { const next = e.target.value; setService(next); if (!who(next).some((d) => d.id === dentist)) setDentist(who(next)[0].id); }}>
              {services.map((s) => <option key={s.id} value={s.id}>{s.name} ({showMinutes(s.duration_minutes)})</option>)}
            </select>
          )}
        </Field>
        <Field label="Dentist">
          {(props) => <select {...props} name="dentist" className="field" value={dentist} onChange={(e) => setDentist(e.target.value)}>{who(service).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
        </Field>
      </div>
      <TimeField {...{ service, dentist, zone, day, time }} onDay={setDay} onTime={setTime} />
      <Field label="Patient's full name">{(props) => <input {...props} name="name" required maxLength={120} autoComplete="off" className="field" />}</Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Phone">{(props) => <input {...props} name="phone" type="tel" maxLength={40} autoComplete="off" className="field" />}</Field>
        <Field label="Email (optional)" hint="Without one, they won't get a confirmation or reminder.">{(props) => <input {...props} name="email" type="email" maxLength={200} autoComplete="off" className="field" />}</Field>
      </div>
      <Field label="Note for the team (optional)">{(props) => <textarea {...props} name="note" maxLength={2000} className="field" />}</Field>
      {state.error && <Alert>{state.error}</Alert>}
      <Submit pending={pending}>Add appointment</Submit>
    </form>
  );
}
