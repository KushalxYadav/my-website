"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/**
 * Scroll-scrubbed hand-off: the KY square appears, grows until the screen is solid blue,
 * then the blue dims to #000. The strand background fades with it (see StrandsBackground).
 */
export default function Transition() {
  const root = useRef<HTMLElement>(null);
  const square = useRef<HTMLDivElement>(null);
  const letters = useRef<HTMLSpanElement>(null);
  const black = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ctx = gsap.context(() => {
      const coverScale = () => {
        const s = square.current!.offsetWidth || 96;
        return (Math.hypot(window.innerWidth, window.innerHeight) / s) * 1.15;
      };

      if (reduced) {
        // plain fades: square fades in, screen fades to blue, then to black
        gsap.set(square.current, { scale: 1, opacity: 0 });
        const tl = gsap.timeline({ scrollTrigger: { trigger: el, start: "top top", end: "bottom bottom", scrub: true } });
        tl.to(square.current, { opacity: 1, duration: 0.2 })
          .to(square.current, { scale: coverScale, duration: 0.001 }, 0.45)
          .to(letters.current, { opacity: 0, duration: 0.001 }, 0.45)
          .to(black.current, { opacity: 1, duration: 0.3 }, 0.7);
        return;
      }

      gsap.set(square.current, { scale: 0.4, opacity: 0, rotate: -8 });
      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: el, start: "top top", end: "bottom bottom", scrub: 0.6, invalidateOnRefresh: true },
      });
      tl.to(square.current, { opacity: 1, scale: 1, rotate: 0, duration: 0.16, ease: "power2.out" })
        .to(square.current, { scale: coverScale, duration: 0.42, ease: "power3.in" }, 0.2)
        .to(letters.current, { opacity: 0, filter: "blur(6px)", duration: 0.12 }, 0.24)
        .to(square.current, { borderRadius: 4, duration: 0.3 }, 0.3)
        .to({}, { duration: 0.08 })
        .to(black.current, { opacity: 1, duration: 0.3, ease: "power1.inOut" }, 0.68);
    }, el);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={root} id="transition" aria-hidden className="relative h-[260vh]">
      <div className="sticky top-0 grid h-[100svh] place-items-center overflow-hidden">
        <div
          ref={square}
          className="grid h-24 w-24 place-items-center rounded-[26px] bg-gradient-to-b from-[#4DA8FF] to-[#3B82F6] opacity-0 shadow-[0_0_80px_-10px_rgba(59,130,246,0.9),inset_0_1px_0_rgba(255,255,255,0.3)] will-change-transform"
        >
          <span ref={letters} className="text-[2.2rem] font-semibold tracking-tight text-white">
            KY
          </span>
        </div>
        <div ref={black} className="pointer-events-none absolute inset-0 bg-black opacity-0" />
      </div>
    </section>
  );
}
