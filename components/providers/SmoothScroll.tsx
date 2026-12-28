"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { MotionConfig } from "framer-motion";
import { Star } from "@/components/sections/Marks";

gsap.registerPlugin(ScrollTrigger);

type ScrollOpts = { immediate?: boolean; offset?: number; duration?: number; easing?: (t: number) => number; onComplete?: () => void; focus?: boolean };
type Ctx = {
  scrollTo: (target: string | number | HTMLElement, opts?: ScrollOpts) => void;
  reducedMotion: boolean;
  /** The Lenis instance (null with reduced motion). Sections may tune its options while pinned. */
  getLenis: () => Lenis | null;
};

const ScrollCtx = createContext<Ctx>({ scrollTo: () => {}, reducedMotion: false, getLenis: () => null });

/** True while a scroll was started by code (anchor links, keyboard steps, snapping), not by the user. */
export const programmaticScroll = { active: false };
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
  const curtain = useRef<HTMLDivElement>(null);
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
      programmaticScroll.active = true;
      lenisRef.current.scrollTo(el ?? (target as number), {
        offset,
        immediate: opts?.immediate,
        duration: opts?.duration ?? 1.4,
        easing: opts?.easing,
        force: true,
        onComplete: () => {
          programmaticScroll.active = false;
          opts?.onComplete?.();
        },
      });
      if (opts?.immediate) programmaticScroll.active = false;
    } else {
      // Preserve scroll-margin and the fixed header offset without Lenis.
      if (el) el.scrollIntoView({ behavior: "instant" });
      else window.scrollTo({ top: (target as number) + offset, behavior: "instant" });
      opts?.onComplete?.();
    }
    if (el && opts?.focus !== false) {
      // move keyboard focus to the target for screen reader / keyboard users
      if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
      el.focus({ preventScroll: true });
    }
  }, []);

  // Scroll through nearby artwork. Skip intervening chapters on long jumps.
  useEffect(() => {
    const layer = curtain.current!;
    let fade: gsap.core.Timeline | undefined;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest?.("a[href^='#']") as HTMLAnchorElement | null;
      if (!a) return;
      const hash = a.getAttribute("href")!;
      if (hash.length < 2) return;
      const el = document.querySelector<HTMLElement>(hash);
      if (!el) return;
      e.preventDefault();
      fade?.kill();
      const jump = Math.abs(el.getBoundingClientRect().top) > window.innerHeight * 1.6;
      const navigate = () => {
        scrollTo(el, {
          immediate: reducedMotion || jump,
          duration: 1.1,
          easing: t => 0.5 - 0.5 * Math.cos(Math.PI * t),
        });
        history.replaceState(null, "", hash);
      };
      if (jump && !reducedMotion) {
        layer.classList.toggle("to-paper", el.matches(".paper, #contact"));
        fade = gsap.timeline()
          .fromTo(layer, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.24, ease: "sine.inOut" })
          .call(navigate)
          .to(layer, { autoAlpha: 0, duration: 0.38, ease: "sine.inOut" }, "+=0.06");
      } else {
        gsap.set(layer, { autoAlpha: 0 });
        navigate();
      }
    };
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      fade?.kill();
      gsap.set(layer, { autoAlpha: 0 });
    };
  }, [scrollTo, reducedMotion]);

  return (
    <ScrollCtx.Provider value={{ scrollTo, reducedMotion, getLenis: () => lenisRef.current }}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
      <div className="chapter-fade" aria-hidden="true" ref={curtain}><Star /></div>
    </ScrollCtx.Provider>
  );
}
