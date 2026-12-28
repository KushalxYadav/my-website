"use client";

import { motion } from "framer-motion";
import { type ReactNode } from "react";
import { GlassCard } from "@/components/ui/primitives";

export function hash(n: number) {
  // integer hash: identical on server and client (Math.sin differs in the last bits between engines)
  let x = Math.floor(n * 1000) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x ^= x >>> 16;
  return Math.round(((x >>> 0) / 4294967296) * 1e4) / 1e4;
}

export const LEVELS = [4, 8, 16, 32, 64];

/** A bento card: label, title, visual, caption. Enters with fade + rise + blur. */
export function BentoCard({
  label,
  title,
  caption,
  children,
  className = "",
  id,
}: {
  label: string;
  title: ReactNode;
  caption: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20, filter: "blur(10px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      <GlassCard as="article" aria-labelledby={id} className="flex h-full flex-col p-5 sm:p-7">
        <header className="flex items-baseline justify-between gap-4">
          <h3 id={id} className="text-[1.15rem] font-medium tracking-[-0.02em] text-white sm:text-[1.3rem]">
            {title}
          </h3>
          <span className="font-mono text-[0.68rem] text-dim">{label}</span>
        </header>
        <div className="relative my-6 flex-1">{children}</div>
        <p className="max-w-prose text-[0.9rem] leading-relaxed text-muted">{caption}</p>
      </GlassCard>
    </motion.div>
  );
}

/** Equal-width rows of codes: coarse (few wide cells) → fine (many thin cells). */
export function CodeRows({
  filled,
  rowGap = 10,
  rowH = 18,
  showLabels = true,
  styleFor,
}: {
  filled?: (level: number, i: number) => boolean;
  rowGap?: number;
  rowH?: number;
  showLabels?: boolean;
  styleFor?: (level: number, i: number, n: number) => React.CSSProperties;
}) {
  return (
    <div className="flex flex-col" style={{ gap: rowGap }}>
      {LEVELS.map((n, k) => (
        <div key={k} className="flex items-center gap-3">
          {showLabels && (
            <span className="w-14 shrink-0 font-mono text-[0.62rem] text-dim">
              L{k + 1} <span className="text-dim/60">·{n}</span>
            </span>
          )}
          <div className="flex flex-1" style={{ gap: n > 32 ? 1 : 2, height: rowH }}>
            {Array.from({ length: n }, (_, i) => {
              const on = filled ? filled(k, i) : true;
              return (
                <span
                  key={i}
                  className="flex-1 rounded-[3px] transition-[background-color,box-shadow,opacity] duration-300"
                  style={
                    styleFor
                      ? styleFor(k, i, n)
                      : {
                          background: on ? `rgba(77,168,255,${0.45 + hash(k * 50 + i) * 0.55})` : "rgba(255,255,255,0.05)",
                          boxShadow: on ? "0 0 10px -2px rgba(59,130,246,0.8)" : "none",
                        }
                  }
                />
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
