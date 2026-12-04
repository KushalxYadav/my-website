"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { MotionConfig } from "framer-motion";

gsap.registerPlugin(ScrollTrigger);

type Ctx = {
  scrollTo: (target: string | number | HTMLElement, opts?: { immediate?: boolean; offset?: number }) => void;
  reducedMotion: boolean;
};

const ScrollCtx = createContext<Ctx>({ scrollTo: () => {}, reducedMotion: false });
export const useSmoothScroll = () => useContext(ScrollCtx);

export function useReducedMotion() {
  const [rm, setRm] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setRm(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return rm;
}

export default function SmoothScroll({ children }: { children: React.ReactNode }) {
  const lenisRef = useRef<Lenis | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) return;
    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.9,
      touchMultiplier: 1.4,
    });
    lenisRef.current = lenis;
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [reducedMotion]);

  // Fonts and lazy canvases change layout; keep ScrollTrigger measurements fresh.
  useEffect(() => {
    const refresh = () => ScrollTrigger.refresh();
    document.fonts?.ready.then(refresh);
    window.addEventListener("load", refresh);
    return () => window.removeEventListener("load", refresh);
  }, []);

  const scrollTo = useCallback<Ctx["scrollTo"]>((target, opts) => {
    const offset = opts?.offset ?? 0;
    let el: HTMLElement | null = null;
    if (typeof target === "string") el = document.querySelector<HTMLElement>(target);
    else if (target instanceof HTMLElement) el = target;

    if (lenisRef.current) {
      lenisRef.current.scrollTo(el ?? (target as number), {
        offset,
        immediate: opts?.immediate,
        duration: 1.4,
      });
    } else {
      const y = el ? el.getBoundingClientRect().top + window.scrollY + offset : (target as number);
      window.scrollTo({ top: y, behavior: opts?.immediate ? "auto" : "smooth" });
    }
    if (el) {
      // move keyboard focus to the target for screen reader / keyboard users
      if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
      el.focus({ preventScroll: true });
    }
  }, []);

  // Intercept in-page anchor clicks so they use Lenis
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest?.("a[href^='#']") as HTMLAnchorElement | null;
      if (!a) return;
      const hash = a.getAttribute("href")!;
      if (hash.length < 2) return;
      const el = document.querySelector<HTMLElement>(hash);
      if (!el) return;
      e.preventDefault();
      scrollTo(el);
      history.replaceState(null, "", hash);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [scrollTo]);

  return (
    <ScrollCtx.Provider value={{ scrollTo, reducedMotion }}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </ScrollCtx.Provider>
  );
}
