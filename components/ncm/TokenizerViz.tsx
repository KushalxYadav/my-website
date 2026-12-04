"use client";

import { motion, useScroll, useTransform } from "framer-motion";
import { useRef } from "react";
import { CodeRows, hash, LEVELS } from "./parts";

const SAMPLE = "Once upon a time, there was a little girl named Lily. She loved ";

/**
 * Scroll-scrubbed: the 64-byte strip compresses into 5 levels of codes, each row filling coarse → fine.
 * Uses a CSS variable (--p) so scrolling causes zero React re-renders. Without JS everything is visible.
 */
export default function TokenizerViz() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.95", "end 0.55"] });
  const p = useTransform(scrollYProgress, (v) => v);
  const stripScale = useTransform(scrollYProgress, [0.05, 0.35], [1, 0.82]);
  const stripOpacity = useTransform(scrollYProgress, [0.05, 0.4], [1, 0.45]);

  return (
    <motion.div ref={ref} style={{ ["--p" as string]: p }} className="flex h-full flex-col justify-center gap-5">
      <div>
        <p className="mb-2 flex justify-between font-mono text-[0.62rem] text-dim">
          <span>input · 64 bytes</span>
          <span aria-hidden>utf-8</span>
        </p>
        <motion.div style={{ scaleX: stripScale, opacity: stripOpacity }} className="origin-center">
          <div className="flex gap-px" aria-hidden>
            {SAMPLE.split("").map((ch, i) => (
              <span
                key={i}
                title={ch}
                className="h-6 flex-1 rounded-[2px] bg-white/[0.07]"
                style={{ opacity: 0.5 + hash(ch.charCodeAt(0)) * 0.5 }}
              />
            ))}
          </div>
          <p className="mt-2 truncate font-mono text-[0.66rem] text-muted">“{SAMPLE}”</p>
        </motion.div>
      </div>

      <div className="flex items-center gap-3 font-mono text-[0.62rem] text-dim" aria-hidden>
        <span className="h-px flex-1 bg-gradient-to-r from-transparent via-blue/50 to-transparent" />
        encode · residual VQ
        <span className="h-px flex-1 bg-gradient-to-r from-transparent via-blue/50 to-transparent" />
      </div>

      <CodeRows
        rowH={16}
        rowGap={8}
        styleFor={(k, i, n) => {
          // row k starts at 0.22 + k*0.11 and fills across 0.22 of progress, left → right
          const start = 0.22 + k * 0.11 + (i / n) * 0.2;
          const lum = 0.45 + hash(k * 50 + i) * 0.55;
          return {
            background: `rgba(77,168,255,${lum})`,
            boxShadow: "0 0 10px -2px rgba(59,130,246,0.7)",
            opacity: `clamp(0.06, calc((var(--p) - ${start.toFixed(3)}) * 30), 1)` as unknown as number,
          };
        }}
      />
      <p className="sr-only">
        Animation: a strip of 64 bytes is encoded into five levels of discrete codes with {LEVELS.join(", ")} codes, from
        coarse to fine.
      </p>
    </motion.div>
  );
}
