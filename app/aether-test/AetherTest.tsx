"use client";

import { useEffect, useRef, useState } from "react";
import AetherSection from "@/components/aether/AetherSection";
import { CONFIG } from "@/components/aether/config";

// CONFIG overrides from the URL, e.g. ?speed.maxStepsPerSecond=2&render.toneMapping=aces
function applyOverrides(q: URLSearchParams) {
  q.forEach((v, k) => {
    const [g, key] = k.split(".");
    const grp = (CONFIG as unknown as Record<string, Record<string, unknown>>)[g];
    if (grp && key && key in grp) grp[key] = typeof grp[key] === "number" ? Number(v) : typeof grp[key] === "boolean" ? v !== "false" : v;
  });
}

/**
 * /aether-test — the ΛETHER section in isolation, with the lil-gui panel (?nogui hides it).
 * /aether-test?still&w=3840&h=2160&spp=256&P=1.45 renders the fallback still from the same shader.
 */
export default function AetherTest() {
  const [mode, setMode] = useState<"section" | "still" | null>(null);
  const [debug, setDebug] = useState(true);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    applyOverrides(q);
    setDebug(!q.has("nogui"));
    setMode(q.has("still") ? "still" : "section");
  }, []);
  if (mode === "still") return <StillRender />;
  if (mode === "section") return <AetherSection debug={debug} />;
  return null;
}

function StillRender() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [msg, setMsg] = useState("rendering…");
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await new Promise((r) => setTimeout(r, 50));
      if (cancelled) return;
      const q = new URLSearchParams(location.search);
      applyOverrides(q);
      const P = Number(q.get("P") ?? 1.45);
      const spp = Number(q.get("spp") ?? 64);
      const [{ createEngine }, { cameraAt, timelineAt }, { asset }] = await Promise.all([
        import("@/components/aether/engine"),
        import("@/components/aether/timeline"),
        import("@/lib/content"),
      ]);
      const canvas = ref.current!;
      const e = await createEngine(canvas, { base: asset(""), offscreen: true, forceWebGL: q.has("webgl") });
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const tl = timelineAt(P);
      e.setFrame({ cam: cameraAt(P, w / h, w < 768, true), stars: tl.stars, disk: tl.disk, lens: 0, lensPos: 0, ring: tl.ring, horizon: tl.horizon, core: 0, fade: 1, scrim: 0 }, true);
      const t0 = performance.now();
      await e.renderStill(spp);
      const cap = await e.capture();
      const out = document.createElement("canvas");
      out.width = cap.width;
      out.height = cap.height;
      const ctx = out.getContext("2d")!;
      const img = ctx.createImageData(cap.width, cap.height);
      const flip = e.backend === "webgl2";
      for (let y = 0; y < cap.height; y++) {
        const sy = flip ? cap.height - 1 - y : y;
        img.data.set(cap.data.subarray(sy * cap.width * 4, (sy + 1) * cap.width * 4), y * cap.width * 4);
      }
      ctx.putImageData(img, 0, 0);
      (window as unknown as { __still: string }).__still = out.toDataURL("image/png");
      setMsg(`done ${cap.width}×${cap.height} ${spp} spp in ${((performance.now() - t0) / 1000).toFixed(1)}s (${e.backend})`);
      e.destroy();
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <div style={{ position: "fixed", inset: 0, background: "#000" }}>
      <canvas ref={ref} style={{ width: "100%", height: "100%" }} />
      <pre id="msg" style={{ position: "absolute", top: 8, left: 8, color: "#8e8fb8", font: "12px monospace" }}>{msg}</pre>
    </div>
  );
}
