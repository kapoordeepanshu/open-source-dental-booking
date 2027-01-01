"use client";

import { useActionState, useRef, useState } from "react";
import { bookAction, type FormState } from "@/app/(public)/actions";
import { SlotPicker } from "@/components/slot-picker";
import { Alert, Field, Submit, submitWith } from "@/components/ui";
import { WaitlistForm } from "@/components/waitlist-form";
import { showDay, showMinutes, showPrice, showTime } from "@/lib/time";
import type { Clinic, Dentist, DentistService, Service } from "@/lib/types";

type Props = {
  services: Service[];
  dentists: Dentist[];
  links: DentistService[];
  clinic: Clinic;
  today: string;
  lastDay: string;
  /** One id per chosen time: pressing the button twice can't book twice. */
  firstRequest: string;
  initial: { service: string | null; dentist: string | null; start: string | null };
};

export function BookingFlow({ services, dentists, links, clinic, today, lastDay, firstRequest, initial }: Props) {
  const offers = (dentist: string, service: string) => links.some((l) => l.dentist_id === dentist && l.service_id === service);
  const [dentist, setDentist] = useState(() => (dentists.some((d) => d.id === initial.dentist) ? initial.dentist : null));
  const [serviceId, setServiceId] = useState(
    () => (services.find((s) => s.id === initial.service) ?? services.find((s) => !dentist || offers(dentist, s.id)) ?? services[0]).id,
  );
  const [start, setStartOnly] = useState(initial.start);
  const [request, setRequest] = useState(firstRequest);
  const setStart = (value: string | null) => {
    setStartOnly(value);
    setRequest(crypto.randomUUID());
  };
  const [refresh, setRefresh] = useState(0);
  const details = useRef<HTMLElement>(null);

  const [state, submit, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const result = await bookAction(previous, form);
    if (result?.slotTaken) {
      setStart(null);
      setRefresh((n) => n + 1);
    }
    return result;
  }, {});

  const service = services.find((s) => s.id === serviceId)!;
  const available = dentists.filter((d) => offers(d.id, serviceId));
  const chosenDentist = available.find((d) => d.id === dentist);

  return (
    <div className="mt-8 grid gap-12 lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0 space-y-12">
        <section aria-labelledby="step-treatment">
          <h2 id="step-treatment" className="text-2xl">
            1. Treatment and dentist
          </h2>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <Field label="Treatment" hint={service.description}>
              {(props) => (
                <select
                  {...props}
                  className="field"
                  value={serviceId}
                  onChange={(e) => {
                    setServiceId(e.target.value);
                    if (dentist && !offers(dentist, e.target.value)) setDentist(null);
                    setStart(null);
                  }}
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Dentist" hint={chosenDentist?.title || "You'll see whoever is free at the time you choose."}>
              {(props) => (
                <select
                  {...props}
                  className="field"
                  value={dentist ?? ""}
                  onChange={(e) => {
                    setDentist(e.target.value || null);
                    setStart(null);
                  }}
                >
                  <option value="">Anyone who is free</option>
                  {available.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
        </section>

        <section aria-labelledby="step-time">
          <h2 id="step-time" className="text-2xl">
            2. Day and time
          </h2>
          {state.slotTaken && !start && (
            <div className="mt-4">
              <Alert>{state.error}</Alert>
            </div>
          )}
          <div className="mt-5">
            <SlotPicker
              key={`${serviceId}|${dentist}`}
              service={serviceId}
              dentist={dentist}
              zone={clinic}
              today={today}
              lastDay={lastDay}
              value={start}
              refresh={refresh}
              onChange={(value) => {
                setStart(value);
                if (value) requestAnimationFrame(() => details.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
              }}
            />
          </div>
          <details className="panel group mt-2">
            <summary className="flex min-h-13 items-center justify-between gap-3 px-4 py-3 font-semibold">
              No time that suits you? Join the waitlist
              <span aria-hidden className="text-2xl font-normal leading-none text-mark transition-transform group-open:rotate-45">
                +
              </span>
            </summary>
            <div className="border-t border-line p-4">
              <WaitlistForm service={service} dentist={chosenDentist ?? null} today={today} lastDay={lastDay} />
            </div>
          </details>
        </section>

        <section ref={details} aria-labelledby="step-details" className="scroll-mt-6">
          <h2 id="step-details" className="text-2xl">
            3. Your details
          </h2>
          {!start ? (
            <p className="mt-4 text-soft">Choose a time first.</p>
          ) : (
            <form onSubmit={submitWith(submit)} className="mt-5 space-y-5" noValidate>
              <input type="hidden" name="service" value={serviceId} />
              <input type="hidden" name="dentist" value={dentist ?? ""} />
              <input type="hidden" name="start" value={new Date(start).toISOString()} />
              <input type="hidden" name="request" value={request} />
              <PatientFields errors={state.fields} />
              <Field label="Anything we should know? (optional)" hint="For example, if you're nervous or need step-free access. Please don't include your medical history." error={state.fields?.note}>
                {(props) => <textarea {...props} name="note" maxLength={1000} className="field" />}
              </Field>
              {state.error && !state.slotTaken && <Alert>{state.error}</Alert>}
              <div className="rounded-xl bg-mark-pale p-5 lg:hidden">
                <Summary {...{ service, clinic, start }} dentist={chosenDentist} />
              </div>
              <Submit pending={pending} className="btn btn-main min-h-13 w-full text-lg sm:w-auto sm:px-8">
                {service.requires_approval ? "Request this appointment" : "Book this appointment"}
              </Submit>
              <p className="text-sm text-soft">
                {service.requires_approval
                  ? "The clinic checks this treatment before confirming. Your time is held while you wait."
                  : "It's confirmed straight away, and we'll email you the details."}
              </p>
            </form>
          )}
        </section>
      </div>

      <aside aria-label="Your appointment" className="hidden lg:block">
        <div className="sticky top-6 rounded-xl bg-mark-pale p-6">
          <Summary {...{ service, clinic, start }} dentist={chosenDentist} />
        </div>
      </aside>
    </div>
  );
}

function Summary({ service, clinic, start, dentist }: { service: Service; clinic: Clinic; start: string | null; dentist?: Dentist }) {
  return (
    <>
      <p className="text-xl font-bold leading-snug">{start ? `${showDay(start, clinic)} at ${showTime(start, clinic)}` : "No time chosen yet"}</p>
      <dl className="mt-4 space-y-3">
        {[
          ["Treatment", `${service.name}, ${showMinutes(service.duration_minutes)}`],
          ["With", dentist?.name ?? "Anyone who is free"],
          ["Price", showPrice(service.price_cents, clinic)],
          ...(clinic.address ? [["Where", clinic.address]] : []),
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-soft">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {service.price_cents !== null && <p className="mt-4 text-sm text-soft">You pay at the clinic, not online.</p>}
    </>
  );
}

export function PatientFields({ errors = {} }: { errors?: Record<string, string> }) {
  return (
    <>
      <Field label="Full name" error={errors.name}>
        {(props) => <input {...props} name="name" autoComplete="name" required maxLength={120} className="field" />}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Email" hint="We send your confirmation here." error={errors.email}>
          {(props) => <input {...props} name="email" type="email" autoComplete="email" required maxLength={200} className="field" />}
        </Field>
        <Field label="Phone" hint="Only used if we need to reach you quickly." error={errors.phone}>
          {(props) => <input {...props} name="phone" type="tel" autoComplete="tel" required maxLength={40} className="field" />}
        </Field>
      </div>
      <div aria-hidden className="absolute -left-[9999px]">
        <label>
          Leave this empty
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
    </>
  );
}
