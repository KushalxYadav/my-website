"use client";

import { AnimatePresence, motion, useInView, useMotionValue, useSpring, useTransform } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "@/components/providers/SmoothScroll";

const LEVELS = [4, 8, 16, 32, 64];

type Row = { step: number; l: number[]; bpb: number };

function hash(n: number) {
  // integer hash: identical on server and client (Math.sin differs in the last bits between engines)
  let x = Math.floor(n * 1000) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x ^= x >>> 16;
  return Math.round(((x >>> 0) / 4294967296) * 1e4) / 1e4;
}

/** Illustrative replay of a training log. L1 stays flat at unigram entropy, by design. */
function makeRow(step: number): Row {
  const start = [4.3, 4.6, 4.9, 5.2, 5.5];
  const floor = [4.1, 3.14, 2.49, 1.99, 1.59];
  const decay = Math.exp(-step / 9000);
  const l = floor.map((f, i) => {
    const jitter = (hash(step * 0.01 + i * 13) - 0.5) * (i === 0 ? 0.01 : 0.05);
    return f + (start[i] - f) * decay * (i === 0 ? 0.2 : 1) + jitter;
  });
  const bpb = 3.58 + 1.4 * decay + (hash(step * 0.07) - 0.5) * 0.03;
  return { step, l, bpb };
}

export default function TrainingCard() {
  const reduced = useReducedMotion();
  const card = useRef<HTMLDivElement>(null);
  const visible = useInView(card);
  const [rows, setRows] = useState<Row[]>(() => [18200, 18400, 18600, 18800, 19000].map(makeRow));
  const stepRef = useRef(19000);

  useEffect(() => {
    if (reduced || !visible) return;
    const id = setInterval(() => {
      stepRef.current += 200;
      const r = makeRow(stepRef.current);
      setRows((prev) => [...prev.slice(-4), r]);
    }, 2600);
    return () => clearInterval(id);
  }, [reduced, visible]);

  // mouse parallax tilt
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 60, damping: 18, mass: 0.8 });
  const sy = useSpring(my, { stiffness: 60, damping: 18, mass: 0.8 });
  const rotY = useTransform(sx, (v) => -9 + v * 8);
  const rotX = useTransform(sy, (v) => 5 - v * 7);
  const tx = useTransform(sx, (v) => v * 10);
  const ty = useTransform(sy, (v) => v * 8);

  useEffect(() => {
    if (reduced || !visible) return;
    const onMove = (e: PointerEvent) => {
      mx.set((e.clientX / window.innerWidth) * 2 - 1);
      my.set((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [mx, my, reduced, visible]);

  return (
    <div ref={card} className="relative [perspective:1400px]">
      {/* glow behind card */}
      <div
        aria-hidden
        className="absolute -inset-10 -z-10 rounded-[40px] bg-[radial-gradient(closest-side,rgba(59,130,246,0.22),transparent)] blur-2xl"
      />
      <motion.figure
        style={{ rotateY: rotY, rotateX: rotX, x: tx, y: ty, transformStyle: "preserve-3d" }}
        initial={{ opacity: 0, y: 30, filter: "blur(12px)" }}
        viewport={{ once: true }}
        whileInView={{ opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
        transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1], delay: 0.5 }}
        className="glass w-full max-w-[520px] overflow-hidden !rounded-[20px] !bg-[#0a0f18]/70"
        aria-label="Illustrative NCM-Mini training run: 64 bytes are encoded into 5 levels of codes, from 4 coarse codes to 64 fine ones, with a live-updating loss log."
      >
        {/* header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
          <div className="flex items-center gap-1.5" aria-hidden>
            <span className="h-2.5 w-2.5 rounded-full bg-white/10" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/10" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/10" />
          </div>
          <p className="flex min-w-0 items-center gap-2 truncate font-mono text-[0.7rem] text-muted">
            <span className="truncate">ncm-mini · 26M params · mps bf16 ·</span>
            <span className="flex items-center gap-1.5 text-blue-bright">
              <span className="dot dot-pulse !h-[5px] !w-[5px]" aria-hidden />
              running
            </span>
          </p>
        </div>

        <Diagram animate={visible && !reduced} />

        {/* log */}
        <div className="border-t border-white/[0.06] px-4 pb-3 pt-2.5 font-mono text-[0.62rem] sm:text-[0.66rem]">
          <div className="grid grid-cols-[1.35fr_repeat(5,1fr)_1.05fr] gap-x-2 pb-1.5 text-dim" aria-hidden>
            <span>step</span>
            {LEVELS.map((_, i) => (
              <span key={i}>L{i + 1}</span>
            ))}
            <span className="text-right">bits/B</span>
          </div>
          <ol className="relative h-[92px] overflow-hidden" aria-live="off">
            <AnimatePresence initial={false}>
              {rows.map((r, idx) => (
                <motion.li
                  key={r.step}
                  layout
                  initial={{ opacity: 0, y: 14, filter: "blur(4px)" }}
                  animate={{ opacity: idx === rows.length - 1 ? 1 : 0.4 + idx * 0.12, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -14 }}
                  transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                  className="grid h-[18.4px] grid-cols-[1.35fr_repeat(5,1fr)_1.05fr] items-center gap-x-2 text-muted"
                >
                  <span className="text-fg/80">{r.step.toLocaleString("en-US")}</span>
                  {r.l.map((v, i) => (
                    <span key={i} className={i === 0 ? "text-blue-bright/90" : ""}>
                      {v.toFixed(2)}
                    </span>
                  ))}
                  <span className="text-right text-fg/80">{r.bpb.toFixed(2)}</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
          <p className="mt-2 flex justify-between text-[0.6rem] text-dim">
            <span>tinystories · val</span>
            <span>replay · illustrative values</span>
          </p>
        </div>
      </motion.figure>
    </div>
  );
}

function Diagram({ animate }: { animate: boolean }) {
  const W = 480;
  const H = 196;
  const left = { x: 18, y: 50, s: 74 };
  const rowX = 176;
  const rowW = W - rowX - 18;
  const rowH = 15;
  const rowY = (k: number) => 22 + k * 33;

  const rows = useMemo(
    () =>
      LEVELS.map((n, k) => {
        const gap = n > 32 ? 1 : 2;
        const cw = (rowW - gap * (n - 1)) / n;
        return Array.from({ length: n }, (_, i) => ({
          x: rowX + i * (cw + gap),
          w: cw,
          o: 0.18 + hash(k * 100 + i) * 0.5,
          flicker: hash(k * 31 + i * 7) > 0.82,
          delay: hash(k * 9 + i) * 6,
        }));
      }),
    [rowW],
  );

  const paths = LEVELS.map((_, k) => {
    const x0 = left.x + left.s + 6;
    const y0 = left.y + left.s / 2;
    const x1 = rowX - 8;
    const y1 = rowY(k) + rowH / 2;
    return `M ${x0} ${y0} C ${x0 + 46} ${y0}, ${x1 - 46} ${y1}, ${x1} ${y1}`;
  });

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" aria-hidden>
      <defs>
        <linearGradient id="cell" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4DA8FF" />
          <stop offset="1" stopColor="#3B82F6" />
        </linearGradient>
        <radialGradient id="pulse">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.35" stopColor="#4DA8FF" />
          <stop offset="1" stopColor="#3B82F6" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* 64 bytes */}
      <g>
        {Array.from({ length: 64 }, (_, i) => {
          const c = i % 8;
          const r = Math.floor(i / 8);
          const s = left.s / 8;
          return (
            <rect
              key={i}
              x={left.x + c * s + 0.6}
              y={left.y + r * s + 0.6}
              width={s - 1.2}
              height={s - 1.2}
              rx={1.2}
              fill="#fff"
              opacity={0.06 + hash(i * 3.3) * 0.12}
            />
          );
        })}
        <rect x={left.x - 4} y={left.y - 4} width={left.s + 8} height={left.s + 8} rx={8} fill="none" stroke="rgba(255,255,255,0.12)" />
        <text x={left.x + left.s / 2} y={left.y + left.s + 22} textAnchor="middle" className="fill-[#8b93a3] font-mono" fontSize="10">
          64 bytes
        </text>
      </g>

      {/* connectors */}
      {paths.map((d, k) => (
        <g key={k}>
          <path d={d} fill="none" stroke="rgba(77,168,255,0.22)" strokeWidth={1} />
          {animate && (
            <circle r={3.2} fill="url(#pulse)">
              <animateMotion dur={`${2.6 + k * 0.25}s`} begin={`${k * 0.45}s`} repeatCount="indefinite" path={d} keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.45 0 0.2 1" />
            </circle>
          )}
        </g>
      ))}

      {/* code rows, coarse → fine */}
      {rows.map((cells, k) => (
        <g key={k}>
          <text x={W - 16} y={rowY(k) - 4} textAnchor="end" className="fill-[#5b6372] font-mono" fontSize="8.5">
            L{k + 1} · {LEVELS[k]}
          </text>
          {cells.map((c, i) => (
            <rect
              key={i}
              x={c.x}
              y={rowY(k)}
              width={c.w}
              height={rowH}
              rx={Math.min(3, c.w / 3)}
              fill="url(#cell)"
              opacity={c.o}
            >
              {animate && c.flicker && (
                <animate
                  attributeName="opacity"
                  values={`${c.o};1;${c.o}`}
                  dur="1.6s"
                  begin={`${c.delay}s`}
                  repeatCount="indefinite"
                  keyTimes="0;0.2;1"
                />
              )}
            </rect>
          ))}
        </g>
      ))}
    </svg>
  );
}
