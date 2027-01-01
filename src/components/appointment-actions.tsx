"use client";

import { useActionState, useState, useTransition } from "react";
import { saveNoteAction, setStatusAction, staffRescheduleAction } from "@/app/staff/actions";
import { TimeField } from "@/components/time-field";
import { Alert, Field, Submit, submitWith } from "@/components/ui";
import { clinicMoment, type Zone } from "@/lib/time";
import type { ActionResult, AppointmentStatus, Dentist } from "@/lib/types";

type Props = { id: string; status: AppointmentStatus; started: boolean; service: string; dentist: string; dentists: Dentist[]; zone: Zone; day: string; time: string };

export function AppointmentActions({ id, status, started, service, dentist: current, dentists, zone, day: firstDay, time: firstTime }: Props) {
  const [pending, begin] = useTransition();
  const [error, setError] = useState<string>();
  const [panel, setPanel] = useState<"move" | "cancel" | null>(null);
  const [dentist, setDentist] = useState(current);
  const [day, setDay] = useState(firstDay);
  const [time, setTime] = useState(firstTime);
  const run = (action: () => Promise<ActionResult>) =>
    begin(async () => {
      const result = await action();
      setError(result.error);
      if (!result.error) setPanel(null);
    });
  const set = (next: AppointmentStatus) => () => run(() => setStatusAction(id, next));
  const open = status === "pending" || status === "confirmed";

  return (
    <div className="mt-6">
      <div className="flex flex-wrap gap-3">
        {status === "pending" && <button type="button" className="btn btn-main" disabled={pending} onClick={set("confirmed")}>Confirm</button>}
        {status === "pending" && <button type="button" className="btn" disabled={pending} onClick={set("declined")}>Decline</button>}
        {status === "confirmed" && started && <button type="button" className="btn btn-main" disabled={pending} onClick={set("completed")}>Mark as completed</button>}
        {status === "confirmed" && started && <button type="button" className="btn" disabled={pending} onClick={set("no_show")}>Mark as a no-show</button>}
        {(status === "completed" || status === "no_show") && <button type="button" className="btn" disabled={pending} onClick={set("confirmed")}>Undo &ldquo;{status === "completed" ? "completed" : "no-show"}&rdquo;</button>}
        {open && <button type="button" className="btn" aria-expanded={panel === "move"} onClick={() => setPanel(panel === "move" ? null : "move")}>Move</button>}
        {open && <button type="button" className="btn btn-bad" aria-expanded={panel === "cancel"} onClick={() => setPanel(panel === "cancel" ? null : "cancel")}>Cancel appointment</button>}
      </div>
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      {panel === "cancel" && (
        <div className="panel mt-4 p-5">
          <h2 className="text-lg">Cancel this appointment?</h2>
          <p className="mt-1">The patient gets an email, and the time is offered to the waitlist. You can&apos;t undo this.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Submit type="button" pending={pending} className="btn btn-bad" onClick={set("cancelled")}>Yes, cancel it</Submit>
            <button type="button" className="btn" onClick={() => setPanel(null)}>Keep it</button>
          </div>
        </div>
      )}
      {panel === "move" && (
        <div className="panel mt-4 space-y-5 p-5">
          <h2 className="text-lg">Move this appointment</h2>
          <Field label="Dentist">{(props) => <select {...props} className="field" value={dentist} onChange={(e) => setDentist(e.target.value)}>{dentists.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}</Field>
          <TimeField {...{ service, dentist, zone, day, time }} onDay={setDay} onTime={setTime} ignore={id} />
          <Submit type="button" pending={pending} disabled={pending || !day || !time} onClick={() => run(() => staffRescheduleAction(id, dentist, clinicMoment(day, time, zone.timezone).toISOString()))}>Move and email the patient</Submit>
        </div>
      )}
    </div>
  );
}

export function NoteForm({ id, note }: { id: string; note: string }) {
  const [state, submit, pending] = useActionState(saveNoteAction.bind(null, id), {} as ActionResult);
  return (
    <form onSubmit={submitWith(submit)} className="mt-9 space-y-3">
      <Field label="Note for the team" hint="Patients never see this.">{(props) => <textarea {...props} name="staff_note" defaultValue={note} maxLength={2000} className="field" />}</Field>
      {state.error && <Alert>{state.error}</Alert>}
      <div className="flex items-center gap-4"><Submit pending={pending} className="btn">Save note</Submit>{state.ok && !pending && <span role="status" className="font-medium text-good">{state.message}</span>}</div>
    </form>
  );
}
