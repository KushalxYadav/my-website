"use client";

import { useEffect, useRef, useState } from "react";
import { canUseWebGL, clamp01, isLowEnd, isSmallScreen, prefersReducedMotion, smooth } from "@/lib/gpu";
import type { StrandsHandle } from "./strandsScene";
import { asset } from "@/lib/content";

/**
 * Fixed full-screen light-strand field behind the page.
 * - Lazy-loads Three.js after first paint.
 * - Fades out through the blue→black transition and stays off for ΛETHER; returns at About.
 * - Low-end / no WebGL: static image. Reduced motion: a single static frame.
 */
export default function StrandsBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"pending" | "webgl" | "static">("pending");

  useEffect(() => {
    const low = isLowEnd() || !canUseWebGL();
    if (low) {
      setMode("static");
    } else {
      setMode("webgl");
    }
  }, []);

  // Page-level opacity of the background (used by both modes)
  useEffect(() => {
    if (mode === "pending") return;
    let handle: StrandsHandle | null = null;
    let cancelled = false;
    let raf = 0;
    const wrap = wrapRef.current!;

    const computeOpacity = () => {
      const vh = window.innerHeight;
      const tr = document.getElementById("transition")?.getBoundingClientRect();
      const ab = document.getElementById("about")?.getBoundingClientRect();
      if (ab && ab.top < vh) return smooth(0, 1, clamp01((vh - ab.top) / (vh * 0.9)));
      // full strength in the hero, calmer behind dense content
      const ncm = document.getElementById("ncm")?.getBoundingClientRect();
      const calm = ncm ? 1 - 0.38 * smooth(vh, vh * 0.2, ncm.top) : 1;
      if (tr) {
        const p = clamp01(-tr.top / Math.max(1, tr.height - vh));
        const back = smooth(vh, 0, tr.top); // brighten again as the logo appears
        return (calm + (1 - calm) * back) * (1 - smooth(0.35, 0.8, p));
      }
      return calm;
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      // smaller screens put text over the ribbon more often: keep it calmer there
      const o = computeOpacity() * (window.innerWidth < 768 ? 0.7 : 1);
      wrap.style.opacity = String(o);
      if (handle) {
        handle.setOpacity(o);
        const max = document.documentElement.scrollHeight - window.innerHeight;
        handle.setScroll(max > 0 ? window.scrollY / max : 0);
      }
    };
    raf = requestAnimationFrame(tick);

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      handle?.setMouse((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    if (mode === "webgl") {
      const start = () =>
        import("./strandsScene").then(({ createStrands }) => {
          if (cancelled || !canvasRef.current) return;
          const small = isSmallScreen();
          const reduced = prefersReducedMotion();
          try {
            handle = createStrands(canvasRef.current, {
              strands: small ? 650 : 1500,
              segments: small ? 110 : 150,
              particles: small ? 500 : 1400,
              glow: small ? 18 : 34,
              animate: !reduced,
              dpr: Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75),
            });
            canvasRef.current.dataset.ready = "1";
          } catch {
            setMode("static");
          }
        });
      const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number })
        .requestIdleCallback;
      if (ric) ric(start, { timeout: 600 });
      else setTimeout(start, 120);
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      handle?.destroy();
    };
  }, [mode]);

  return (
    <div ref={wrapRef} aria-hidden className="pointer-events-none fixed inset-0 z-0">
      <div
        className="strands-fallback absolute inset-0"
        style={
          mode === "static"
            ? { backgroundImage: `url(${asset("/fallback/strands.webp")})`, backgroundSize: "cover", backgroundPosition: "center" }
            : undefined
        }
      />
      {mode === "webgl" && (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-1000 data-[ready=1]:opacity-100"
        />
      )}
      {/* vignette keeps text areas calm */}
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_45%,transparent_40%,rgba(5,7,10,0.75)_100%)]" />
    </div>
  );
}
