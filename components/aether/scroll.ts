// Cinematic scroll: slow, smoothed, rate-limited and softly snapped. Produces the step position P.
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type Lenis from "lenis";
import { CONFIG } from "./config";
import { holdCentre, inHold, STEPS, zones } from "./timeline";
import { programmaticScroll } from "@/components/providers/SmoothScroll";

gsap.registerPlugin(ScrollTrigger);

const expoOut = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

export type Governor = {
  /** Animation position P ∈ [0, 7] after scrub, velocity clamp and easing. */
  readonly P: number;
  /** Raw (scroll) position, unsmoothed. */
  readonly raw: number;
  pinned: () => boolean;
  update: (dt: number) => number;
  /** Scroll so the animation lands on step i's HOLD zone. */
  goToStep: (i: number, immediate?: boolean) => void;
  rebuild: () => void;
  destroy: () => void;
};

export function createGovernor(opts: {
  section: HTMLElement;
  getLenis: () => Lenis | null;
  scrollTo: (y: number, o: { duration?: number; easing?: (t: number) => number; immediate?: boolean; onComplete?: () => void; focus?: boolean }) => void;
  reduced: boolean;
}): Governor {
  const { section } = opts;
  const proxy = { p: 0 };
  let raw = 0;
  let P = 0;
  let st: ScrollTrigger | null = null;
  let tween: gsap.core.Tween | null = null;
  let lastInput = performance.now();
  let snapping = false;
  let saved: { lerp?: number; wheel?: number; touch?: number } | null = null;
  let lastY = window.scrollY;
  let jumping = false; // scrollbar drag / jump: let the animation catch up instead of pulling the page back

  const build = () => {
    st?.kill();
    tween?.kill();
    // ScrollTrigger maps scroll → raw P; the scrubbed tween smooths it (CONFIG.speed.scrub seconds)
    tween = gsap.fromTo(
      proxy,
      { p: 0 },
      {
        p: STEPS,
        ease: "none",
        scrollTrigger: {
          trigger: section,
          start: "top top",
          end: "bottom bottom",
          scrub: opts.reduced ? true : CONFIG.speed.scrub,
          onUpdate: (s) => (raw = s.progress * STEPS),
          onRefresh: (s) => (raw = s.progress * STEPS),
        },
      },
    );
    st = tween.scrollTrigger ?? null;
  };
  build();

  const sectionTop = () => section.getBoundingClientRect().top + window.scrollY;
  const range = () => Math.max(1, section.offsetHeight - window.innerHeight);
  const yFor = (p: number) => sectionTop() + (p / STEPS) * range();
  const pinned = () => {
    const r = section.getBoundingClientRect();
    return r.top <= 1 && r.bottom >= window.innerHeight - 1;
  };

  const markInput = () => {
    lastInput = performance.now();
    snapping = false;
  };
  window.addEventListener("wheel", markInput, { passive: true });
  window.addEventListener("touchmove", markInput, { passive: true });
  window.addEventListener("keydown", markInput);

  const tuneLenis = (inside: boolean) => {
    const l = opts.getLenis();
    if (!l) return;
    const o = l.options as { lerp?: number; wheelMultiplier?: number; touchMultiplier?: number };
    if (inside && !saved) {
      saved = { lerp: o.lerp, wheel: o.wheelMultiplier, touch: o.touchMultiplier };
      o.lerp = CONFIG.speed.lenisLerp;
      o.wheelMultiplier = CONFIG.speed.wheelMultiplier;
      o.touchMultiplier = CONFIG.speed.touchMultiplier;
    } else if (!inside && saved) {
      o.lerp = saved.lerp;
      o.wheelMultiplier = saved.wheel;
      o.touchMultiplier = saved.touch;
      saved = null;
    }
  };

  const update = (dt: number) => {
    const r = section.getBoundingClientRect();
    const near = r.top < window.innerHeight * 1.5 && r.bottom > -window.innerHeight * 0.5;
    tuneLenis(near);
    const target = opts.reduced ? raw : proxy.p;

    if (opts.reduced || !near) {
      // off screen (or reduced motion): no need to hold anything back
      P = target;
      return P;
    }
    // velocity clamp: never faster than maxStepsPerSecond, easing out as it arrives (no overshoot)
    const diff = target - P;
    const v = Math.min(CONFIG.speed.maxStepsPerSecond, Math.abs(diff) * 2.4 + 0.004);
    const stepMove = Math.sign(diff) * Math.min(Math.abs(diff), v * dt);
    P += stepMove;

    const y = window.scrollY;
    if (Math.abs(y - lastY) > window.innerHeight * 0.8) jumping = true;
    lastY = y;
    if (jumping && Math.abs(target - P) < 0.05) jumping = false;

    const l = opts.getLenis();
    if (l && pinned() && !programmaticScroll.active && !jumping) {
      // the scroll may not run ahead of the animation: a hard flick cannot skip a step
      const lead = CONFIG.speed.maxLead;
      const lo = yFor(Math.max(0, P - lead));
      const hi = yFor(Math.min(STEPS, P + lead));
      const lt = l as unknown as { targetScroll: number; animatedScroll: number };
      if (lt.targetScroll > hi) lt.targetScroll = hi;
      if (lt.targetScroll < lo && P > 0.001) lt.targetScroll = lo;
    }

    // soft snap: stopped mid-transition → ease into the nearest HOLD zone
    const idle = (performance.now() - lastInput) / 1000;
    if (
      !snapping &&
      !programmaticScroll.active &&
      idle > CONFIG.speed.snapDelay &&
      pinned() &&
      Math.abs(target - P) < 0.02 &&
      Math.abs(raw - proxy.p) < 0.02 &&
      !inHold(P) &&
      P > 0.05 &&
      P < STEPS - 0.05
    ) {
      const i = Math.floor(P);
      const z = zones();
      const f = P - i;
      const here = holdCentre(i);
      const next = holdCentre(Math.min(STEPS - 1, i + 1));
      // in the appear zone: settle on this step; past the hold: whichever HOLD is nearer
      const dest = f < z.appear ? here : Math.abs(next - P) < Math.abs(P - here) ? next : here;
      snapping = true;
      opts.scrollTo(yFor(dest), { duration: CONFIG.speed.snapDuration, easing: expoOut, focus: false, onComplete: () => (snapping = false) });
    }
    return P;
  };

  const goToStep = (i: number, immediate = false) => {
    const dest = holdCentre(Math.max(0, Math.min(STEPS - 1, i)));
    markInput();
    snapping = true;
    opts.scrollTo(yFor(dest), { duration: Math.max(1.2, Math.abs(dest - P) * 1.6), easing: expoOut, immediate, focus: false, onComplete: () => (snapping = false) });
  };

  return {
    get P() {
      return P;
    },
    get raw() {
      return raw;
    },
    pinned,
    update,
    goToStep,
    rebuild: () => {
      build();
      ScrollTrigger.refresh();
    },
    destroy: () => {
      tuneLenis(false);
      st?.kill();
      tween?.kill();
      window.removeEventListener("wheel", markInput);
      window.removeEventListener("touchmove", markInput);
      window.removeEventListener("keydown", markInput);
    },
  };
}
