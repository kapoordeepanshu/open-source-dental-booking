"use client";

import { Check, Mail, X } from "lucide-react";
import { useEffect, useRef } from "react";

const SLOTS = [
  ["09:00", "Check-up"],
  ["09:45", "Scale and polish"],
  ["11:15", "White filling"],
  ["14:00", "Check-up"],
];

/** Shows how a cancelled time is filled again. Scrolling plays it; without motion it shows the end. */
export function RefillStory({ cutoff }: { cutoff: number }) {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let stopped = false;
    let clean = () => {};
    Promise.all([import("gsap"), import("gsap/ScrollTrigger")])
      .then(([{ default: gsap }, { ScrollTrigger }]) => {
        if (stopped || !root.current) return;
        gsap.registerPlugin(ScrollTrigger);
        const scope = gsap.context(() => {
          const line = gsap.timeline({ defaults: { ease: "power2.inOut" }, scrollTrigger: { trigger: "[data-diary]", start: "top 72%", end: "bottom 62%", scrub: 0.5 } });
          line
            .set("[data-claimed], [data-free]", { autoAlpha: 0 })
            .set("[data-booked]", { autoAlpha: 1 })
            .to("[data-booked]", { xPercent: 70, rotation: 5, duration: 1 }, 0.3)
            .to("[data-booked]", { autoAlpha: 0, duration: 0.5 }, 0.8)
            .to("[data-free]", { autoAlpha: 1, duration: 0.3 }, 0.9)
            .from("[data-mail]", { x: 0, y: 0, scale: 0.4, autoAlpha: 0, stagger: 0.14, duration: 0.7 }, 1.3)
            .to("[data-mail]:not([data-winner])", { autoAlpha: 0.35, duration: 0.4 }, 2.5)
            .fromTo("[data-claimed]", { autoAlpha: 0, yPercent: 60 }, { autoAlpha: 1, yPercent: 0, duration: 0.7, ease: "back.out(1.5)" }, 2.6)
            .from("[data-progress]", { scaleY: 0, transformOrigin: "top", ease: "none", duration: 3.3 }, 0);
        }, root);
        clean = () => scope.revert();
      })
      .catch(() => {});
    return () => {
      stopped = true;
      clean();
    };
  }, []);

  return (
    <section ref={root} aria-labelledby="waitlist" className="mx-2 mt-24 overflow-clip rounded-[1.75rem] bg-ink py-16 text-white sm:mx-3 sm:rounded-[2.5rem] sm:py-24">
      <div className="wrap grid items-center gap-14 lg:grid-cols-2">
        <div>
          <h2 id="waitlist" className="text-[clamp(2.1rem,4.6vw,3.75rem)] font-extrabold tracking-[-0.035em]">
            No time that suits you? One may open up
          </h2>
          <div className="relative mt-9 pl-8">
            <span aria-hidden className="absolute bottom-1 left-0 top-1 w-1 rounded-full bg-white/20" />
            <span aria-hidden data-progress className="absolute bottom-1 left-0 top-1 w-1 rounded-full bg-[#ffb51f]" />
            <ol className="space-y-7">
              <li>
                <h3 className="text-xl">Someone cancels</h3>
                <p className="mt-1 max-w-[46ch] text-white/80">
                  Patients move or cancel from the link in their email{cutoff > 0 ? `, until ${cutoff} ${cutoff === 1 ? "hour" : "hours"} before` : ""}. No phone call, no account.
                </p>
              </li>
              <li>
                <h3 className="text-xl">Everyone waiting hears at once</h3>
                <p className="mt-1 max-w-[46ch] text-white/80">If you joined the waitlist and the time fits, we email you straight away.</p>
              </li>
              <li>
                <h3 className="text-xl">The first to claim it gets it</h3>
                <p className="mt-1 max-w-[46ch] text-white/80">One tap and it&apos;s yours. Not quick enough? You stay on the list.</p>
              </li>
            </ol>
          </div>
        </div>

        <div data-diary aria-hidden className="relative mx-auto w-full max-w-md select-none rounded-3xl bg-white p-4 text-ink sm:p-5">
          <ul className="space-y-2.5">
            {SLOTS.map(([time, name], i) => (
              <li key={time} className="grid grid-cols-[3.5rem_1fr] items-center gap-3">
                <span className="text-sm font-semibold tabular-nums text-soft">{time}</span>
                {i !== 2 ? (
                  <span className="flex h-16 items-center rounded-xl bg-mark-pale px-4 font-semibold">{name}</span>
                ) : (
                  <span className="relative block h-16">
                    <span data-free className="invisible absolute inset-0 flex items-center rounded-xl border-2 border-dashed border-edge px-4 font-semibold text-soft">Free again</span>
                    <span data-booked className="invisible absolute inset-0 flex items-center justify-between rounded-xl bg-mark-pale px-4 font-semibold">
                      {name}
                      <X className="size-5 text-bad" />
                    </span>
                    <span data-claimed className="absolute inset-0 flex items-center justify-between rounded-xl bg-[#ffb51f] px-4 font-bold">
                      Claimed by Maya
                      <Check className="size-5" strokeWidth={3} />
                    </span>
                  </span>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex gap-2.5 border-t border-line pt-4">
            {["Theo", "Maya", "Aisha"].map((name) => (
              <span key={name} data-mail data-winner={name === "Maya" || undefined} className={`flex flex-1 items-center justify-center gap-2 rounded-full py-2.5 text-sm font-semibold ${name === "Maya" ? "bg-mark text-white" : "bg-mist"}`}>
                <Mail className="size-4" />
                {name}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
