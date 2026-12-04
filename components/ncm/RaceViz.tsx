"use client";

import { useInView } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/components/providers/SmoothScroll";
import { CodeRows, hash } from "./parts";

const TICK = 120; // ms per decoding step, same for both sides

export default function RaceViz() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.5 });
  const reduced = useReducedMotion();
  const [t, setT] = useState(64); // SSR / reduced motion: show the finished state
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (!inView || reduced) return;
    setT(0);
    let step = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      step++;
      setT(step);
      if (step < 64) timer = setTimeout(next, TICK);
      else timer = setTimeout(() => setRun((r) => r + 1), 2600);
    };
    timer = setTimeout(next, 500);
    return () => clearTimeout(timer);
  }, [inView, reduced, run]);

  const ar = Math.min(t, 64);
  const ncm = Math.min(t, 5);
  const ncmDone = t >= 5;
  const arDone = t >= 64;

  return (
    <div ref={ref} className="grid h-full grid-cols-2 gap-4 sm:gap-6">
      {/* autoregressive */}
      <div className="flex flex-col">
        <p className="font-mono text-[0.66rem] text-muted">autoregressive</p>
        <p className="mt-1 font-mono text-[0.66rem] tabular-nums text-dim" aria-hidden>
          step <span className={arDone ? "text-fg" : "text-fg/80"}>{String(ar).padStart(2, "0")}</span> / 64
        </p>
        <div className="mt-4 grid grid-cols-8 gap-[3px]" aria-hidden>
          {Array.from({ length: 64 }, (_, i) => {
            const on = i < ar;
            const head = i === ar - 1 && !arDone;
            return (
              <span
                key={i}
                className="aspect-square rounded-[3px] transition-colors duration-200"
                style={{
                  background: head ? "#ffffff" : on ? `rgba(160,170,190,${0.35 + hash(i) * 0.3})` : "rgba(255,255,255,0.05)",
                }}
              />
            );
          })}
        </div>
      </div>

      {/* NCM */}
      <div className="flex flex-col">
        <p className="font-mono text-[0.66rem] text-blue-bright">NCM</p>
        <p className="mt-1 font-mono text-[0.66rem] tabular-nums text-dim" aria-hidden>
          step <span className="text-fg">{ncm}</span> / 5{" "}
          <span className={`ml-1 text-blue-bright transition-opacity duration-500 ${ncmDone && !arDone ? "opacity-100" : "opacity-0"}`}>
            done
          </span>
        </p>
        <div className="mt-4 flex flex-1 flex-col justify-between">
          <CodeRows showLabels={false} rowH={14} rowGap={6} filled={(k) => k < ncm} />
          <p
            className={`mt-4 font-mono text-[0.66rem] leading-snug transition-all duration-700 ${
              ncmDone ? "text-fg opacity-100" : "opacity-0"
            }`}
            aria-hidden
          >
            5 steps <span className="text-dim">vs</span> {arDone ? 64 : "…"}
          </p>
        </div>
      </div>
      <p className="sr-only">
        Animation: an autoregressive model takes 64 steps to produce 64 bytes, one per step. NCM produces the same output in
        5 steps, one whole level per step.
      </p>
    </div>
  );
}
