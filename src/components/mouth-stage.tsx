"use client";

import { useEffect, useRef, useState } from "react";
import type { Mouth } from "@/lib/mouth";
import type { ToothArea } from "@/lib/types";

export const AREA_TEXT: Record<ToothArea, string> = {
  all: "Covers every tooth",
  front: "Usually the front teeth",
  back: "Usually the back teeth",
  wisdom: "The wisdom teeth",
  single: "Usually one tooth",
};

/**
 * One loose tooth that drops into its place in the jaw as you scroll from the
 * top of the page to the treatments. `track` is the element that is scrolled.
 * Without WebGL, or with reduced motion, it is a still picture instead.
 */
export function MouthStage({ area, track }: { area: ToothArea; track: React.RefObject<HTMLElement | null> }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const show = useRef<((area: ToothArea) => void) | null>(null);
  const wanted = useRef(area);
  const [mode, setMode] = useState<"loading" | "live" | "still">("loading");
  const live = mode === "live";

  useEffect(() => {
    wanted.current = area;
    show.current?.(area);
  }, [area]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let stopped = false;
    let clean = () => {};

    async function start() {
      const [{ createMouth }, { default: gsap }, { ScrollTrigger }, data] = await Promise.all([
        import("@/lib/mouth"),
        import("gsap"),
        import("gsap/ScrollTrigger"),
        fetch("/teeth/teeth.bin").then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("teeth.bin")))),
      ]);
      if (stopped || !canvas.current || !box.current || !track.current) return;
      let mouth: Mouth;
      try {
        mouth = createMouth(canvas.current, data);
      } catch {
        setMode("still"); // no graphics card
        return;
      }
      gsap.registerPlugin(ScrollTrigger);
      const { state } = mouth;
      const stage = box.current;
      const treatments = track.current.querySelector("#treatments");

      const scope = gsap.context(() => {
        const wide = gsap.matchMedia();
        const play = (trigger: ScrollTrigger.Vars) =>
          gsap
            .timeline({ defaults: { ease: "none" }, scrollTrigger: { scrub: 0.6, ...trigger } })
            .to(state, { spin: Math.PI * 2, duration: 0.8, ease: "power1.inOut" }, 0)
            .to(state, { rise: 1, duration: 0.6, ease: "power2.out" }, 0.1)
            .to(state, { seated: 1, duration: 0.6, ease: "power2.inOut" }, 0.4);
        wide.add("(min-width: 1024px)", () => void play({ trigger: track.current, start: "top top", endTrigger: treatments, end: "top 30%" }));
        // On tall screens the tooth is in view before any scrolling, so never start earlier than the top.
        const start = () => Math.max(1, stage.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.55);
        wide.add("(max-width: 1023.98px)", () => void play({ trigger: stage, start, end: () => start() + window.innerHeight * 0.4 }));
        gsap.to(state, { float: 1, duration: 2.4, ease: "sine.inOut", yoyo: true, repeat: -1 });
      });

      const tiltX = gsap.quickTo(state, "tiltX", { duration: 0.9, ease: "power3" });
      const tiltY = gsap.quickTo(state, "tiltY", { duration: 0.9, ease: "power3" });
      const point = (event: PointerEvent) => {
        if (event.pointerType !== "mouse") return;
        tiltY((event.clientX / window.innerWidth - 0.5) * 0.7);
        tiltX((event.clientY / window.innerHeight - 0.5) * 0.35);
      };
      window.addEventListener("pointermove", point, { passive: true });

      show.current = (next) => {
        gsap.to(state, { turn: mouth.turnFor(next), duration: 0.9, ease: "power3.inOut", overwrite: "auto" });
        const lit = mouth.lights(next);
        mouth.teeth.forEach((tooth, i) => {
          gsap.to(tooth, { lit: lit[i] ? 1 : 0, duration: 0.4, delay: lit[i] ? 0.25 : 0, overwrite: "auto" });
          if (lit[i]) gsap.fromTo(tooth, { pop: 0 }, { pop: 1, duration: 0.25, delay: 0.3, yoyo: true, repeat: 1, ease: "power2.out", overwrite: false });
        });
      };
      show.current(wanted.current);

      const size = new ResizeObserver(() => {
        if (stage.clientWidth && stage.clientHeight) mouth.resize(stage.clientWidth, stage.clientHeight, Math.min(window.devicePixelRatio, 2));
      });
      size.observe(stage);

      // Draws only while it can be seen.
      let seen = false;
      const sight = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting === seen) return;
        seen = entry.isIntersecting;
        if (seen) gsap.ticker.add(mouth.render);
        else gsap.ticker.remove(mouth.render);
      });
      sight.observe(stage);

      clean = () => {
        show.current = null;
        gsap.ticker.remove(mouth.render);
        window.removeEventListener("pointermove", point);
        sight.disconnect();
        size.disconnect();
        gsap.killTweensOf([state, ...mouth.teeth]);
        scope.revert();
        mouth.dispose();
      };
      setMode("live");
    }

    start().catch((error) => {
      console.warn("The 3D teeth didn't load:", error);
      if (!stopped) setMode("still");
    });
    return () => {
      stopped = true;
      clean();
    };
  }, [track]);

  return (
    <div ref={box} className="pointer-events-none relative size-full mask-b-from-88%">
      <picture>
        {mode === "loading" && <source media="(prefers-reduced-motion: no-preference)" srcSet="/teeth/tooth.webp" />}
        <img src={`/teeth/${area}.webp`} alt="" width={1000} height={820} className={`absolute inset-0 size-full object-contain ${live ? "opacity-0" : ""}`} />
      </picture>
      <canvas ref={canvas} aria-hidden className={`absolute inset-0 size-full transition-opacity duration-500 ${live ? "opacity-100" : "opacity-0"}`} />
    </div>
  );
}
