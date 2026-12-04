"use client";

import { motion } from "framer-motion";

const ease = [0.16, 1, 0.3, 1] as const;

function Bar({
  label,
  value,
  width,
  tone,
  delay,
  range,
}: {
  label: string;
  value: string;
  width: number; // 0..1
  tone: "blue" | "light" | "muted";
  delay: number;
  range?: number; // optional lighter extension (for 10–14×)
}) {
  const color =
    tone === "blue"
      ? "linear-gradient(90deg,#3B82F6,#4DA8FF)"
      : tone === "light"
        ? "linear-gradient(90deg,rgba(232,236,243,0.55),rgba(232,236,243,0.8))"
        : "repeating-linear-gradient(135deg,rgba(139,147,163,0.35) 0 6px,rgba(139,147,163,0.22) 6px 12px)";
  return (
    <div className="grid grid-cols-[4.5rem_1fr_4.2rem] items-center gap-3 font-mono text-[0.7rem]">
      <span className={tone === "blue" ? "text-blue-bright" : "text-muted"}>{label}</span>
      <span className="relative h-2.5 overflow-hidden rounded-full bg-white/[0.04]">
        {range ? (
          <motion.span
            className="absolute inset-y-0 left-0 rounded-full bg-blue/25"
            initial={{ width: 0 }}
            whileInView={{ width: `${(width + range) * 100}%` }}
            viewport={{ once: true, amount: 0.8 }}
            transition={{ duration: 1.6, ease, delay: delay + 0.2 }}
          />
        ) : null}
        <motion.span
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ background: color, boxShadow: tone === "blue" ? "0 0 14px rgba(59,130,246,0.7)" : undefined }}
          initial={{ width: 0 }}
          whileInView={{ width: `${width * 100}%` }}
          viewport={{ once: true, amount: 0.8 }}
          transition={{ duration: 1.4, ease, delay }}
        />
      </span>
      <span className={`text-right tabular-nums ${tone === "muted" ? "text-muted" : "text-fg"}`}>{value}</span>
    </div>
  );
}

export default function BenchmarkViz() {
  return (
    <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-10">
      <div>
        <p className="mb-4 flex items-baseline justify-between font-mono text-[0.66rem] text-dim">
          <span>sampling speed</span>
          <span>higher is better</span>
        </p>
        <div className="flex flex-col gap-3">
          <Bar label="AR" value="1×" width={1 / 14} tone="light" delay={0.1} />
          <Bar label="NCM" value="10–14×" width={10 / 14} range={4 / 14} tone="blue" delay={0.25} />
        </div>
      </div>
      <div>
        <p className="mb-4 flex items-baseline justify-between font-mono text-[0.66rem] text-dim">
          <span>quality · bits/byte</span>
          <span>lower is better</span>
        </p>
        <div className="flex flex-col gap-3">
          <Bar label="AR" value="1.14" width={1.14 / 4} tone="light" delay={0.1} />
          <Bar label="NCM" value="3.6" width={3.6 / 4} tone="muted" delay={0.25} />
        </div>
      </div>
      <p className="font-mono text-[0.64rem] text-dim md:col-span-2">
        parameter-matched AR byte model · same validation data
      </p>
    </div>
  );
}
