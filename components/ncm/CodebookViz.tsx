"use client";

import { animate, useInView } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { CODEBOOK } from "@/lib/content";
import { hash } from "./parts";

export default function CodebookViz() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const [mode, setMode] = useState<"before" | "after">("after");
  const [n, setN] = useState<number>(CODEBOOK.after);
  const [touched, setTouched] = useState(false);
  const nRef = useRef(n);
  nRef.current = n;

  // rank of each cell: which codes come back to life first
  const rank = useMemo(() => {
    const idx = Array.from({ length: CODEBOOK.gridSize }, (_, i) => i);
    idx.sort((a, b) => hash(a * 1.7) - hash(b * 1.7));
    const r = new Array<number>(CODEBOOK.gridSize);
    idx.forEach((cell, order) => (r[cell] = order));
    return r;
  }, []);

  // autoplay once: show "before", then bring the dead codes back
  useEffect(() => {
    if (!inView || touched) return;
    setMode("before");
    setN(CODEBOOK.before);
    const t = setTimeout(() => setMode("after"), 1400);
    return () => clearTimeout(t);
  }, [inView, touched]);

  useEffect(() => {
    const target = mode === "before" ? CODEBOOK.before : CODEBOOK.after;
    const c = animate(nRef.current, target, { duration: mode === "after" ? 2 : 0.9, ease: [0.16, 1, 0.3, 1], onUpdate: setN });
    return () => c.stop();
  }, [mode]);

  const shown = Math.round(n);
  const label = mode === "after" && shown >= CODEBOOK.after - 1 ? "400+" : String(shown);

  return (
    <div ref={ref} className="flex h-full flex-col gap-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-[2.6rem] font-medium leading-none tracking-[-0.04em] tabular-nums text-white sm:text-[3rem]" aria-live="polite">
            {label}
          </p>
          <p className="mt-2 font-mono text-[0.66rem] text-dim">codes used per level</p>
        </div>
        <div role="group" aria-label="Codebook usage" className="flex rounded-full border border-white/10 bg-white/[0.03] p-1 font-mono text-[0.68rem]">
          {(["before", "after"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => {
                setTouched(true);
                setMode(m);
              }}
              className={`rounded-full px-3 py-1.5 transition-colors duration-300 ${
                mode === m ? "bg-blue text-white shadow-[0_0_18px_-4px_rgba(59,130,246,0.9)]" : "text-muted hover:text-fg"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.05]" aria-hidden>
        <div
          className="h-full rounded-full bg-gradient-to-r from-blue to-blue-bright shadow-[0_0_12px_rgba(59,130,246,0.8)]"
          style={{ width: `${(n / CODEBOOK.gridSize) * 100}%` }}
        />
      </div>

      <div className="grid grid-cols-[repeat(32,minmax(0,1fr))] gap-[3px]" aria-hidden>
        {rank.map((r, i) => {
          const on = r < shown;
          return (
            <span
              key={i}
              className="aspect-square rounded-full transition-[background-color] duration-500"
              style={{
                background: on ? `rgba(77,168,255,${(0.35 + hash(i) * 0.55).toFixed(2)})` : "rgba(255,255,255,0.045)",
              }}
            />
          );
        })}
      </div>
      <p className="font-mono text-[0.64rem] text-dim">
        <span className="text-muted">before</span> {CODEBOOK.before} live codes ·{" "}
        <span className="text-blue-bright">after</span> 400+ with 32-d quantization
      </p>
    </div>
  );
}
