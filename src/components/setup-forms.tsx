"use client";

import { Plus, X } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { addDentistAction, addTimeOffAction, inviteAction, type InviteResult, saveClinicAction, saveDentistAction, saveHoursAction, saveServiceAction } from "@/app/staff/actions";
import { Alert, Field, Submit, submitWith } from "@/components/ui";
import type { ActionResult, Clinic, Dentist, Service, WorkingHours } from "@/lib/types";

const empty: ActionResult = {};

function Result({ state, pending }: { state: ActionResult; pending: boolean }) {
  if (pending) return null;
  if (state.error) return <Alert>{state.error}</Alert>;
  return state.message ? <Alert tone="good">{state.message}</Alert> : null;
}

function Checkbox({ name, label, hint, defaultChecked, ...rest }: { name: string; label: string; hint?: string } & React.ComponentProps<"input">) {
  return (
    <label className="flex min-h-11 gap-3 py-1.5">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 size-5 shrink-0 accent-mark" {...rest} />
      <span><span className="font-semibold">{label}</span>{hint && <span className="block text-sm text-soft">{hint}</span>}</span>
    </label>
  );
}

export function ServiceForm({ service: s, currency }: { service: Service | null; currency: string }) {
  const [state, submit, pending] = useActionState(saveServiceAction.bind(null, s?.id ?? null), empty);
  return (
    <form onSubmit={submitWith(submit)} className="space-y-5">
      <Field label="Name">{(props) => <input {...props} name="name" defaultValue={s?.name} required maxLength={120} className="field" />}</Field>
      <Field label="Description" hint="One or two sentences patients will understand.">{(props) => <textarea {...props} name="description" defaultValue={s?.description} maxLength={500} className="field min-h-20" />}</Field>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field label="Length (minutes)">{(props) => <input {...props} name="duration_minutes" type="number" min={5} max={480} step={5} defaultValue={s?.duration_minutes ?? 30} required className="field" />}</Field>
        <Field label="Clean-up after (minutes)">{(props) => <input {...props} name="buffer_minutes" type="number" min={0} max={120} step={5} defaultValue={s?.buffer_minutes ?? 0} required className="field" />}</Field>
        <Field label={`Price (${currency})`} hint="Leave empty for “Price on request”.">{(props) => <input {...props} name="price_cents" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={s?.price_cents == null ? "" : s.price_cents / 100} className="field" />}</Field>
        <Field label="Teeth shown on the chart">
          {(props) => <select {...props} name="tooth_area" defaultValue={s?.tooth_area ?? "all"} className="field"><option value="all">All teeth</option><option value="front">Front teeth</option><option value="back">Back teeth</option><option value="wisdom">Wisdom teeth</option><option value="single">One tooth</option></select>}
        </Field>
        <Field label="Position in the list">{(props) => <input {...props} name="sort_order" type="number" min={0} max={1000} defaultValue={s?.sort_order ?? 0} required className="field" />}</Field>
      </div>
      <div>
        <Checkbox name="requires_approval" defaultChecked={s?.requires_approval} label="Check before confirming" hint="Patients send a request. The time is held until you answer." />
        <Checkbox name="active" defaultChecked={s?.active ?? true} label="Patients can book this" />
      </div>
      <Result {...{ state, pending }} />
      <Submit pending={pending}>{s ? "Save treatment" : "Add treatment"}</Submit>
    </form>
  );
}

export function AddDentistForm() {
  const [state, submit, pending] = useActionState(addDentistAction, empty);
  return (
    <form onSubmit={submitWith(submit)} className="panel mt-6 flex flex-wrap items-end gap-3 p-5">
      <div className="min-w-56 flex-1"><Field label="Add a dentist or hygienist">{(props) => <input {...props} name="name" placeholder="Dr Jo Bloggs" required maxLength={120} className="field" />}</Field></div>
      <Submit pending={pending}>Add</Submit>
      {state.error && <div className="w-full"><Alert>{state.error}</Alert></div>}
    </form>
  );
}

export function DentistForm({ dentist: d, services, offered }: { dentist: Dentist; services: Service[]; offered: string[] }) {
  const [state, submit, pending] = useActionState(saveDentistAction.bind(null, d.id), empty);
  return (
    <form onSubmit={submitWith(submit)} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Name">{(props) => <input {...props} name="name" defaultValue={d.name} required maxLength={120} className="field" />}</Field>
        <Field label="Role">{(props) => <input {...props} name="title" defaultValue={d.title} maxLength={120} placeholder="Dentist" className="field" />}</Field>
      </div>
      <Field label="About them" hint="Patients see this on the home page.">{(props) => <textarea {...props} name="bio" defaultValue={d.bio} maxLength={600} className="field min-h-20" />}</Field>
      <fieldset>
        <legend className="mb-1 font-semibold">Treatments they offer</legend>
        {services.length === 0 ? <p className="text-soft">Add a treatment first.</p> : (
          <div className="grid sm:grid-cols-2">{services.map((s) => <label key={s.id} className="flex min-h-11 items-center gap-3"><input type="checkbox" name="services" value={s.id} defaultChecked={offered.includes(s.id)} className="size-5 accent-mark" />{s.name}</label>)}</div>
        )}
      </fieldset>
      <Field label="Position in the list">{(props) => <input {...props} name="sort_order" type="number" min={0} max={1000} defaultValue={d.sort_order} required className="field min-w-0 max-w-36 px-2.5" />}</Field>
      <Checkbox name="active" defaultChecked={d.active} label="Patients can book them" hint="Turn this off when someone leaves. Their past appointments stay." />
      <Result {...{ state, pending }} />
      <Submit pending={pending}>Save details</Submit>
    </form>
  );
}

const DAYS = [[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"], [0, "Sunday"]] as const;
type Shift = Pick<WorkingHours, "weekday" | "start_time" | "end_time">;

export function HoursForm({ dentist, hours }: { dentist: string; hours: Shift[] }) {
  const [shifts, setShifts] = useState(() => hours.map((h) => ({ ...h, start_time: h.start_time.slice(0, 5), end_time: h.end_time.slice(0, 5) })).sort((a, b) => a.start_time.localeCompare(b.start_time)));
  const [state, setState] = useState(empty);
  const [pending, begin] = useTransition();
  const edit = (shift: Shift, change: Partial<Shift>) => setShifts(shifts.map((s) => (s === shift ? { ...s, ...change } : s)));
  const add = (weekday: number) => {
    const last = shifts.filter((s) => s.weekday === weekday).at(-1);
    setShifts([...shifts, last ? { weekday, start_time: last.end_time, end_time: last.end_time } : { weekday, start_time: "09:00", end_time: "17:00" }]);
  };
  return (
    <div>
      <ul className="divide-y divide-line border-y border-line">
        {DAYS.map(([weekday, name]) => {
          const list = shifts.filter((s) => s.weekday === weekday);
          return (
            <li key={weekday} className="grid gap-x-4 gap-y-2 py-3 sm:grid-cols-[7.5rem_1fr_auto] sm:items-start">
              <span className="font-semibold sm:pt-2.5">{name}</span>
              <div className="space-y-2">
                {list.length === 0 && <p className="text-soft sm:pt-2.5">Not working</p>}
                {list.map((s, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input type="time" aria-label={`${name} shift ${i + 1} starts`} value={s.start_time} onChange={(e) => edit(s, { start_time: e.target.value })} className="field min-w-0 max-w-36 px-2.5" />
                    to
                    <input type="time" aria-label={`${name} shift ${i + 1} ends`} value={s.end_time} onChange={(e) => edit(s, { end_time: e.target.value })} className="field min-w-0 max-w-36 px-2.5" />
                    <button type="button" aria-label={`Remove ${name} shift ${i + 1}`} onClick={() => setShifts(shifts.filter((x) => x !== s))} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-mist"><X aria-hidden className="size-5" /></button>
                  </div>
                ))}
              </div>
              <button type="button" className="btn justify-self-start" onClick={() => add(weekday)}><Plus aria-hidden className="size-4" />{list.length ? "Add a shift" : "Add hours"}<span className="sr-only"> on {name}</span></button>
            </li>
          );
        })}
      </ul>
      <p className="my-4 text-sm text-soft">For a lunch break, use two shifts.</p>
      <Result {...{ state, pending }} />
      <Submit type="button" pending={pending} className="btn btn-main mt-4" onClick={() => begin(async () => setState(await saveHoursAction(dentist, shifts)))}>Save hours</Submit>
    </div>
  );
}

export function TimeOffForm({ dentist, today }: { dentist: string | null; today: string }) {
  const [state, submit, pending] = useActionState(addTimeOffAction, empty);
  const [allDay, setAllDay] = useState(true);
  const [from, setFrom] = useState(today);
  return (
    <form onSubmit={submitWith(submit)} className="space-y-4">
      <input type="hidden" name="dentist" value={dentist ?? ""} />
      <div className="grid grid-cols-2 gap-4">
        <Field label="First day">{(props) => <input {...props} type="date" name="from" value={from} min={today} onChange={(e) => setFrom(e.target.value)} required className="field" />}</Field>
        <Field label="Last day">{(props) => <input {...props} key={from} type="date" name="to" defaultValue={from} min={from} required className="field" />}</Field>
      </div>
      <Checkbox name="all_day" label="All day" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
      {!allDay && (
        <div className="grid grid-cols-2 gap-4">
          <Field label="From">{(props) => <input {...props} type="time" name="start" defaultValue="09:00" className="field" />}</Field>
          <Field label="Until">{(props) => <input {...props} type="time" name="end" defaultValue="12:00" className="field" />}</Field>
        </div>
      )}
      <Field label="Reason (optional)" hint="Only the team sees this.">{(props) => <input {...props} name="reason" maxLength={200} className="field" />}</Field>
      <Result {...{ state, pending }} />
      <Submit pending={pending} className="btn">{dentist ? "Add time off" : "Close the clinic"}</Submit>
    </form>
  );
}

export function ClinicForm({ clinic: c, notifyEmail }: { clinic: Clinic; notifyEmail: string }) {
  const [state, submit, pending] = useActionState(saveClinicAction, empty);
  const number = (name: keyof Clinic, label: string, hint?: string) => <Field label={label} hint={hint}>{(props) => <input {...props} name={name} type="number" min={0} defaultValue={c[name]} required className="field" />}</Field>;
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return (
    <form onSubmit={submitWith(submit)} className="mt-7 space-y-10">
      <fieldset className="space-y-5">
        <legend className="mb-4 text-xl font-bold">What patients see</legend>
        <Field label="Clinic name">{(props) => <input {...props} name="name" defaultValue={c.name} required maxLength={120} className="field" />}</Field>
        <Field label="Introduction" hint="Shown at the top of the home page and in search results.">{(props) => <textarea {...props} name="intro" defaultValue={c.intro} maxLength={400} className="field" />}</Field>
        <Field label="Address">{(props) => <input {...props} name="address" defaultValue={c.address} maxLength={300} className="field" />}</Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Phone">{(props) => <input {...props} name="phone" type="tel" defaultValue={c.phone} maxLength={40} className="field" />}</Field>
          <Field label="Email">{(props) => <input {...props} name="email" type="email" defaultValue={c.email} className="field" />}</Field>
          <Field label="Time zone" hint="Booked appointments keep their exact moment if you change this.">{(props) => <><input {...props} name="timezone" defaultValue={c.timezone} list="zones" required className="field" /><datalist id="zones">{zones.map((z) => <option key={z} value={z} />)}</datalist></>}</Field>
          <Field label="Currency" hint="Three letters, such as GBP.">{(props) => <input {...props} name="currency" defaultValue={c.currency} required maxLength={3} className="field uppercase" />}</Field>
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-4 text-xl font-bold">Booking rules</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          {number("slot_step_minutes", "Offer a time every (minutes)")}
          {number("min_notice_minutes", "Shortest notice to book (minutes)")}
          {number("max_advance_days", "How far ahead people can book (days)")}
          {number("cancel_cutoff_hours", "Online changes close (hours before)", "After this, patients have to call.")}
          {number("max_upcoming_per_email", "Upcoming appointments per email address", "Stops one person filling the diary.")}
          {number("waitlist_notice_minutes", "Shortest notice for waitlist offers (minutes)")}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-4 text-xl font-bold">Emails</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          {number("reminder_hours", "Send reminders (hours before)")}
          <Field label="Send booking alerts to" hint="Leave empty for no alerts.">{(props) => <input {...props} name="notify_email" type="email" defaultValue={notifyEmail} className="field" />}</Field>
        </div>
      </fieldset>
      <Result {...{ state, pending }} />
      <Submit pending={pending}>Save settings</Submit>
    </form>
  );
}

export function InviteForm() {
  const [state, submit, pending] = useActionState(inviteAction, {} as InviteResult);
  return (
    <form onSubmit={submitWith(submit)} className="panel mt-8 space-y-5 p-5">
      <h2 className="text-lg">Add someone</h2>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Full name">{(props) => <input {...props} name="full_name" required maxLength={120} autoComplete="off" className="field" />}</Field>
        <Field label="Email">{(props) => <input {...props} name="email" type="email" required autoComplete="off" className="field" />}</Field>
      </div>
      <Field label="Access" hint="Staff run appointments and the waitlist. Admins also change treatments, hours, settings and the team.">
        {(props) => <select {...props} name="role" defaultValue="staff" className="field max-w-60"><option value="staff">Staff</option><option value="admin">Admin</option></select>}
      </Field>
      <Result {...{ state, pending }} />
      {state.link && !pending && <input readOnly aria-label="Link to choose a password" value={state.link} onFocus={(e) => e.currentTarget.select()} className="field" />}
      <Submit pending={pending}>Add and send a link</Submit>
    </form>
  );
}
