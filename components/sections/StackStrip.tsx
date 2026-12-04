"use client";

import { useEffect, useRef, useState } from "react";
import { useInView } from "framer-motion";
import { Reveal } from "@/components/ui/primitives";
import { STACK } from "@/lib/content";
import { useReducedMotion } from "@/components/providers/SmoothScroll";

export default function StackStrip() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const reduced = useReducedMotion();
  const [lit, setLit] = useState(-1);
  const [hover, setHover] = useState(-1);

  useEffect(() => {
    if (!inView || reduced) return;
    const id = setInterval(() => setLit((i) => (i + 1) % STACK.length), 900);
    return () => clearInterval(id);
  }, [inView, reduced]);

  return (
    <section aria-labelledby="stack-title" className="relative py-20 md:py-28">
      <div ref={ref} className="mx-auto max-w-7xl px-5 md:px-8">
        <Reveal>
          <h2 id="stack-title" className="text-center font-mono text-[0.78rem] text-muted">
            tools I actually used in these projects
          </h2>
        </Reveal>
        <ul className="mx-auto mt-10 grid max-w-4xl grid-cols-4 gap-3 sm:gap-4 md:grid-cols-8">
          {STACK.map((t, i) => {
            const on = lit === i || hover === i;
            return (
              <Reveal as="li" key={t.code} delay={i * 0.05} className="flex flex-col items-center gap-2.5">
                <span
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(-1)}
                  className={`grid aspect-square w-full max-w-[76px] place-items-center rounded-2xl border font-mono text-[1.05rem] font-medium transition-all duration-700 ease-out-expo ${
                    on
                      ? "border-blue-bright/70 bg-blue/20 text-white shadow-[0_0_34px_-6px_rgba(59,130,246,0.9),inset_0_0_20px_rgba(77,168,255,0.25)]"
                      : "border-white/[0.08] bg-white/[0.025] text-muted"
                  }`}
                  aria-hidden
                >
                  {t.code}
                </span>
                <span className={`font-mono text-[0.68rem] transition-colors duration-500 ${on ? "text-fg" : "text-dim"}`}>
                  {t.name}
                </span>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
