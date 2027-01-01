"use client";

import { Phone } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { AREA_TEXT, MouthStage } from "@/components/mouth-stage";
import { showMinutes, showPrice, showShortDay, showTime } from "@/lib/time";
import type { Clinic, Service } from "@/lib/types";

/** The top of the home page: the opening, the 3D teeth beside it, and the treatments. */
export function HomePicker({ services, next, clinic }: { services: Service[]; next: Record<string, string[]>; clinic: Clinic }) {
  const [chosen, setChosen] = useState(services[0]?.id);
  const track = useRef<HTMLElement>(null);
  const service = services.find((s) => s.id === chosen);
  const times = (chosen && next[chosen]) || [];
  const first = services.find((s) => next[s.id]?.length);

  return (
    <section ref={track} className="mx-2 overflow-clip rounded-[1.75rem] bg-mark text-white sm:mx-3 sm:rounded-[2.5rem]">
      <div className="wrap grid lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] lg:gap-x-10">
        <div className="pt-12 sm:pt-16 lg:flex lg:min-h-[calc(100dvh-6rem)] lg:flex-col lg:justify-center lg:py-12">
          <h1 className="text-[clamp(3.1rem,7.2vw,6rem)] font-extrabold leading-[0.95] tracking-[-0.045em]">Your dentist, booked in a minute</h1>
          {clinic.intro && <p className="mt-6 max-w-[34ch] text-xl leading-snug text-white/90 sm:text-2xl">{clinic.intro}</p>}
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/book" className="btn btn-big border-white bg-white text-mark hover:bg-mark-pale">
              Book an appointment
            </Link>
            {clinic.phone && (
              <a href={`tel:${clinic.phone.replace(/[^\d+]/g, "")}`} className="btn btn-big border-white/60 bg-transparent text-white hover:bg-mark-deep">
                <Phone aria-hidden className="size-5" />
                {clinic.phone}
              </a>
            )}
          </div>
          {first && (
            <div className="mt-10 max-w-xl border-t border-white/30 pt-5 lg:mt-14">
              <p className="text-white/90">
                Soonest for a <span className="font-semibold text-white">{first.name.toLowerCase()}</span>
              </p>
              <ul className="mt-2.5 flex flex-wrap gap-2">
                {next[first.id].slice(0, 3).map((time) => (
                  <li key={time}>
                    <Link href={`/book?service=${first.id}&start=${encodeURIComponent(time)}`} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-mark-deep px-4 tabular-nums transition-colors hover:bg-ink">
                      {showShortDay(time, clinic)} <strong>{showTime(time, clinic)}</strong>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="h-[21rem] sm:h-[28rem] lg:sticky lg:top-18 lg:-mr-10 lg:h-[calc(100dvh-6rem)]">
            <MouthStage area={service?.tooth_area ?? "all"} track={track} />
          </div>
        </div>

        <div id="treatments" className="scroll-mt-20 pb-5 lg:pb-24 lg:pt-10">
          <h2 className="text-[clamp(2.1rem,4vw,3.25rem)] font-extrabold tracking-[-0.035em]">What do you need done?</h2>
          {!service ? (
            <p className="mt-6 rounded-2xl bg-white p-6 text-lg text-ink">Online booking isn&apos;t open yet. Please contact the clinic to make an appointment.</p>
          ) : (
            <div className="mt-6 -mx-3 rounded-3xl bg-white p-2 text-ink sm:mx-0 sm:p-3">
              <fieldset className="min-w-0">
                <legend className="sr-only">Treatment</legend>
                {services.map((s) => (
                  <label
                    key={s.id}
                    className="grid grid-cols-[1.25rem_1fr_auto] items-baseline gap-x-3.5 rounded-2xl px-4 py-3.5 transition-colors hover:bg-mist has-checked:bg-mark-pale has-focus-visible:outline-3 has-focus-visible:outline-mark"
                  >
                    <input type="radio" name="service" value={s.id} checked={s.id === chosen} onChange={() => setChosen(s.id)} className="size-4.5 translate-y-0.5 accent-mark outline-none" />
                    <span>
                      <span className="text-lg font-bold">{s.name}</span>
                      <span className="block text-soft">{s.description}</span>
                      {s.id === chosen && <span className="mt-1 block text-sm font-semibold text-mark">{AREA_TEXT[s.tooth_area]}</span>}
                    </span>
                    <span className="text-right tabular-nums">
                      <span className="block text-lg font-bold">{showPrice(s.price_cents, clinic)}</span>
                      <span className="block text-sm text-soft">{showMinutes(s.duration_minutes)}</span>
                    </span>
                  </label>
                ))}
              </fieldset>

              <div className="sticky bottom-0 -mx-2 rounded-b-3xl border-t border-line bg-white px-5 py-4 lg:static lg:mx-0 lg:mt-3 lg:px-4" aria-live="polite">
                <h3 className="text-lg">
                  {times.length ? "Next free times" : "No free times soon"}
                  <span className="sr-only"> for {service.name}</span>
                </h3>
                {times.length > 0 ? (
                  <ul className="mt-3 grid grid-cols-2 gap-2">
                    {times.map((time, i) => (
                      <li key={time} className={i > 1 ? "hidden lg:block" : ""}>
                        <Link
                          href={`/book?service=${service.id}&start=${encodeURIComponent(time)}`}
                          className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 rounded-xl border border-edge px-3.5 py-2 transition-colors hover:border-mark hover:bg-mark-pale"
                        >
                          <span>{showShortDay(time, clinic)}</span>
                          <span className="font-bold tabular-nums">{showTime(time, clinic)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-soft">Join the waitlist and we&apos;ll email you when someone cancels.</p>
                )}
                <Link href={`/book?service=${service.id}`} className="btn btn-main mt-3 min-h-12 w-full rounded-xl">
                  {times.length ? "See all times" : "Join the waitlist"}
                </Link>
                {service.requires_approval && <p className="mt-3 hidden text-sm text-soft lg:block">The clinic checks this treatment before confirming. Your time is held while you wait.</p>}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
