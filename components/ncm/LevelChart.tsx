"use client";

import { animate, useInView } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { LEVEL_LOSS } from "@/lib/content";

const C = Math.cos(Math.PI / 6);
const S = Math.sin(Math.PI / 6);

type P3 = [number, number, number]; // x (levels →), z (series ↘), y (up)

/** Isometric extruded bar chart of loss per level at 5M and 26M. */
export default function LevelChart() {
  const ref = useRef<SVGSVGElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.45 });
  const [g, setG] = useState(1); // SSR: full bars

  useEffect(() => {
    if (!inView) {
      setG(0);
      return;
    }
    const c = animate(0, 1, { duration: 2.2, ease: [0.16, 1, 0.3, 1], delay: 0.15, onUpdate: setG });
    return () => c.stop();
  }, [inView]);

  const W = 600;
  const H = 440;
  const unit = 62; // px per x/z unit
  const hUnit = 34; // px per loss unit
  const ox = 150;
  const oy = 196;
  const proj = ([x, z, y]: P3) => [ox + (x - z) * C * unit, oy + (x + z) * S * unit - y * hUnit] as const;
  const pts = (ps: P3[]) => ps.map((p) => proj(p).map((v) => v.toFixed(1)).join(",")).join(" ");

  const series = [
    { ...LEVEL_LOSS.small, z: 0 },
    { ...LEVEL_LOSS.large, z: 1.25 },
  ];
  const bw = 0.78;
  const bd = 0.78;
  const gapX = 1.12;

  type Box = { x: number; z: number; h: number; level: number; s: number; v: number };
  const boxes: Box[] = [];
  series.forEach((s, si) =>
    s.values.forEach((v, li) => {
      // stagger: L1 first, series 2 slightly later
      const local = Math.max(0, Math.min(1, (g * 1.5 - li * 0.08 - si * 0.12) / 1));
      const e = 1 - Math.pow(1 - local, 3);
      boxes.push({ x: li * gapX, z: s.z, h: v * e, level: li, s: si, v });
    }),
  );
  boxes.sort((a, b) => a.x + a.z - (b.x + b.z));

  const ue = LEVEL_LOSS.unigramEntropy;
  const lineStart: P3 = [-0.5, 0.39, ue];
  const lineEnd: P3 = [4 * gapX + bw + 0.7, 0.39, ue];
  const lineStart2: P3 = [-0.5, 1.25 + 0.39, ue];
  const lineEnd2: P3 = [4 * gapX + bw + 0.7, 1.25 + 0.39, ue];
  const [lx, ly] = proj(lineEnd);

  return (
    <div className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="block w-full overflow-visible" role="img" aria-labelledby="lc-title lc-desc">
        <title id="lc-title">Loss per level, 5M vs 26M parameters</title>
        <desc id="lc-desc">
          Fine levels L2 to L5 have lower loss at 26M than at 5M. L1 is identical at both sizes and sits on the unigram
          entropy line.
        </desc>
        <defs>
          <filter id="blueGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="8" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="floorFade" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="rgba(255,255,255,0.05)" />
            <stop offset="1" stopColor="rgba(255,255,255,0)" />
          </linearGradient>
        </defs>

        {/* floor grid */}
        <g opacity={0.6}>
          {Array.from({ length: 7 }, (_, i) => {
            const x = -0.4 + i * 0.95;
            return <polyline key={`gx${i}`} points={pts([[x, -0.4, 0], [x, 2.5, 0]])} stroke="rgba(255,255,255,0.05)" fill="none" />;
          })}
          {Array.from({ length: 4 }, (_, i) => {
            const z = -0.4 + i * 0.96;
            return (
              <polyline key={`gz${i}`} points={pts([[-0.4, z, 0], [5.3, z, 0]])} stroke="rgba(255,255,255,0.05)" fill="none" />
            );
          })}
        </g>

        {/* bars */}
        {boxes.map((b, i) => {
          const isL1 = b.level === 0;
          const { x, z, h } = b;
          const top: P3[] = [
            [x, z, h],
            [x + bw, z, h],
            [x + bw, z + bd, h],
            [x, z + bd, h],
          ];
          const right: P3[] = [
            [x + bw, z, 0],
            [x + bw, z + bd, 0],
            [x + bw, z + bd, h],
            [x + bw, z, h],
          ];
          const front: P3[] = [
            [x, z + bd, 0],
            [x + bw, z + bd, 0],
            [x + bw, z + bd, h],
            [x, z + bd, h],
          ];
          const colors = isL1
            ? { top: "#8cc8ff", right: "#2563eb", front: "#3b82f6", stroke: "rgba(170,215,255,0.7)" }
            : { top: "#3d434f", right: "#1b1f27", front: "#272c35", stroke: "rgba(255,255,255,0.08)" };
          const [tx, ty] = proj([x + bw / 2, z + bd / 2, h]);
          return (
            <g key={i} filter={isL1 ? "url(#blueGlow)" : undefined}>
              <polygon points={pts(right)} fill={colors.right} stroke={colors.stroke} strokeWidth={0.6} />
              <polygon points={pts(front)} fill={colors.front} stroke={colors.stroke} strokeWidth={0.6} />
              <polygon points={pts(top)} fill={colors.top} stroke={colors.stroke} strokeWidth={0.6} />
              <text
                x={tx}
                y={ty - 8}
                textAnchor="middle"
                fontSize={10.5}
                className="font-mono"
                fill={isL1 ? "#bfe0ff" : "#8b93a3"}
                opacity={Math.max(0, (g - 0.75) * 4)}
              >
                {b.v.toFixed(2)}
              </text>
            </g>
          );
        })}

        {/* unigram entropy line, through the top of both L1 bars */}
        <g opacity={Math.max(0, (g - 0.55) * 2.5)}>
          <polyline points={pts([lineStart, lineEnd])} stroke="#4DA8FF" strokeWidth={1.2} strokeDasharray="5 5" fill="none" />
          <polyline points={pts([lineStart2, lineEnd2])} stroke="#4DA8FF" strokeOpacity={0.5} strokeWidth={1} strokeDasharray="5 5" fill="none" />
          <text x={lx + 8} y={ly + 4} fontSize={11} className="font-mono" fill="#4DA8FF">
            unigram entropy
          </text>
        </g>

        {/* level labels on the floor, in front of the 26M row */}
        {LEVEL_LOSS.levels.map((l, i) => {
          const [x, y] = proj([i * gapX + bw / 2, 1.25 + bd + 0.7, 0]);
          return (
            <text key={l} x={x} y={y + 6} textAnchor="middle" fontSize={11} className="font-mono" fill={i === 0 ? "#4DA8FF" : "#8b93a3"}>
              {l}
            </text>
          );
        })}
        {/* series labels */}
        {series.map((s) => {
          const [x, y] = proj([4 * gapX + bw + 0.3, s.z + bd / 2, 0]);
          return (
            <text key={s.label} x={x + 4} y={y + 6} textAnchor="start" fontSize={11} className="font-mono" fill="#e8ecf3">
              {s.label}
            </text>
          );
        })}
      </svg>

      {LEVEL_LOSS.illustrative && (
        <p className="absolute right-0 top-0 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 font-mono text-[0.6rem] text-muted">
          illustrative values
        </p>
      )}

      <div className="sr-only">
        <table>
          <caption>
            Loss per level ({LEVEL_LOSS.unit}){LEVEL_LOSS.illustrative ? ", illustrative placeholder values" : ""}
          </caption>
          <thead>
            <tr>
              <th scope="col">Level</th>
              <th scope="col">{LEVEL_LOSS.small.label}</th>
              <th scope="col">{LEVEL_LOSS.large.label}</th>
            </tr>
          </thead>
          <tbody>
            {LEVEL_LOSS.levels.map((l, i) => (
              <tr key={l}>
                <th scope="row">{l}</th>
                <td>{LEVEL_LOSS.small.values[i]}</td>
                <td>{LEVEL_LOSS.large.values[i]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
