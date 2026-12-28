"use client";

import { useEffect, useRef, useState } from "react";
import { canUseWebGL, isLowEnd, isSmallScreen, prefersReducedMotion } from "@/lib/gpu";
import type { StrandsHandle } from "./strandsScene";
import { asset } from "@/lib/content";

/**
 * Fixed full-screen light-strand field behind the page.
 * - Lazy-loads Three.js as the NCM section approaches.
 * - The chapter edges blend the strands into the surrounding ink.
 * - Low-end / no WebGL: static image. Reduced motion: a single static frame.
 */
export default function StrandsBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"pending" | "webgl" | "static">("pending");

  useEffect(() => {
    const section = document.getElementById("ncm");
    if (!section) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setMode(isLowEnd() || !canUseWebGL() ? "static" : "webgl");
    }, { rootMargin: "500px 0px" });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  // Page-level opacity of the background (used by both modes)
  useEffect(() => {
    if (mode === "pending") return;
    let handle: StrandsHandle | null = null;
    let cancelled = false;
    let raf = 0;
    const wrap = wrapRef.current!;

    const section = document.getElementById("ncm")!;
    const transition = document.getElementById("transition")!;

    const tick = () => {
      raf = requestAnimationFrame(tick);
      // smaller screens put text over the ribbon more often: keep it calmer there
      const visible = section.getBoundingClientRect().top < window.innerHeight &&
        transition.getBoundingClientRect().bottom > 0;
      const o = visible ? (window.innerWidth < 768 ? 0.43 : 0.62) : 0;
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
