"use client";

import { useEffect, useRef, useState } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { gsap } from "gsap";
import { AETHER_STEPS, asset, LINKS } from "@/lib/content";
import { canUseWebGL, clamp01, isLowEnd, isSmallScreen, prefersReducedMotion, smooth } from "@/lib/gpu";
import { MaybeLink } from "@/components/ui/primitives";
import { useSmoothScroll } from "@/components/providers/SmoothScroll";
import type { BlackHoleHandle } from "./blackHoleScene";

gsap.registerPlugin(ScrollTrigger);

const N = AETHER_STEPS.length; // 7

/** Opacity of caption i at continuous step position P (0..7). */
function captionLight(i: number, P: number) {
  if (i === N - 1) return smooth(6.3, 6.7, P);
  const fin = smooth(i - 0.2, i + 0.25, P);
  const fout = 1 - smooth(i + 0.72, i + 0.95, P);
  return i === 0 ? Math.min(smooth(-0.05, 0.3, P), fout) : fin * fout;
}
const bump = (i: number, P: number) => smooth(i - 0.35, i + 0.15, P) * (1 - smooth(i + 0.75, i + 1.05, P));

export default function AetherSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const capRefs = useRef<(HTMLLIElement | null)[]>([]);
  const progressRef = useRef(0);
  const handleRef = useRef<BlackHoleHandle | null>(null);
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<"pending" | "webgl" | "static">("pending");
  const [glint, setGlint] = useState(false);
  const [reduced, setReduced] = useState(false);
  const { scrollTo } = useSmoothScroll();

  useEffect(() => {
    setReduced(prefersReducedMotion());
    setMode(isLowEnd() || !canUseWebGL() ? "static" : "webgl");
  }, []);

  // scroll progress through the pinned scene
  useEffect(() => {
    const el = sectionRef.current!;
    const st = ScrollTrigger.create({
      trigger: el,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (self) => (progressRef.current = self.progress),
      onRefresh: (self) => (progressRef.current = self.progress),
    });
    return () => st.kill();
  }, []);

  // black hole: lazy-load when near, render only while visible
  useEffect(() => {
    if (mode !== "webgl") return;
    const el = sectionRef.current!;
    let handle: BlackHoleHandle | null = null;
    let loading = false;
    let visible = false;
    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting;
        if (visible && !handle && !loading) {
          loading = true;
          import("./blackHoleScene").then(({ createBlackHole }) => {
            if (!canvasRef.current) return;
            const small = isSmallScreen();
            try {
              handle = createBlackHole(canvasRef.current, {
                dpr: Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.6),
                quality: small ? 0 : 1,
                animate: !prefersReducedMotion(),
              });
              handle.setActive(visible);
              handleRef.current = handle;
            } catch {
              setMode("static");
            }
          });
        }
        handle?.setActive(visible);
      },
      { rootMargin: "100% 0px 100% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      handle?.destroy();
      handleRef.current = null;
    };
  }, [mode]);

  // per-frame: captions + shader targets
  useEffect(() => {
    let raf = 0;
    let lastStep = -1;
    let glinted = false;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const P = progressRef.current * N; // 0..7
      const rm = reduced;
      const small = window.innerWidth < 768;

      capRefs.current.forEach((li, i) => {
        if (!li) return;
        const o = captionLight(i, P);
        li.style.opacity = o.toFixed(3);
        li.style.filter = rm || o > 0.995 ? "none" : `blur(${((1 - o) * 10).toFixed(2)}px)`;
        li.style.visibility = o < 0.002 ? "hidden" : "visible";
      });

      const s = Math.min(N - 1, Math.max(0, Math.floor(P + 0.15)));
      if (s !== lastStep) {
        lastStep = s;
        setStep(s);
      }
      if (P > 6.5 && !glinted) {
        glinted = true;
        setGlint(true);
      }

      const h = handleRef.current;
      if (h) {
        const zoomP = rm ? 2.5 : Math.min(P, 6.4);
        const R = rm ? 0.16 : 0.07 * Math.pow(1.27, zoomP);
        const toCentre = smooth(4.6, 6.0, P);
        h.set({
          R: small ? R * 0.92 : R,
          cx: small ? 0.5 : 0.62 + (0.5 - 0.62) * toCentre,
          cy: small ? 0.6 : 0.5,
          base: smooth(-0.05, 0.35, P),
          stars: 0.35 + 0.65 * bump(0, P),
          disk: 0.5 + 0.5 * bump(1, P) + 0.2 * bump(2, P) - 0.15 * (bump(4, P) + bump(5, P)),
          lens: bump(2, P),
          lensPos: -1 + 2 * clamp01((P - 1.8) / 1.1),
          ring: 0.3 + 0.7 * bump(3, P) - 0.1 * bump(5, P),
          horizon: bump(4, P),
          core: bump(5, P),
          fade: smooth(5.95, 6.35, P),
        });
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);

  // keyboard: step through the pinned scene with arrows / Page keys / space
  const goTo = (i: number) => {
    const el = sectionRef.current!;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const range = el.offsetHeight - window.innerHeight;
    const at = i === N - 1 ? 6.8 : i + 0.4;
    scrollTo(top + (at / N) * range, { immediate: reduced });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement;
      if (t.closest("input,textarea,select,[contenteditable]")) return;
      const el = sectionRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const pinned = r.top <= 1 && r.bottom >= window.innerHeight - 1;
      if (!pinned) return;
      const fwd = e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && !e.shiftKey);
      const back = e.key === "ArrowUp" || e.key === "PageUp" || (e.key === " " && e.shiftKey);
      const cur = Math.min(N - 1, Math.max(0, Math.floor(progressRef.current * N + 0.15)));
      if (fwd && cur < N - 1) {
        e.preventDefault();
        goTo(cur + 1);
      } else if (back && cur > 0) {
        e.preventDefault();
        goTo(cur - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const last = AETHER_STEPS[N - 1];

  return (
    <section
      ref={sectionRef}
      id="aether"
      aria-labelledby="aether-title"
      className="aether relative bg-black"
      style={{ height: "700vh" }}
    >
      <div className="aether-stage sticky top-0 h-[100svh] overflow-hidden bg-black">
        {/* black hole */}
        {mode === "webgl" && <canvas ref={canvasRef} aria-hidden className="absolute inset-0 h-full w-full" />}
        {mode === "static" && (
          <div
            aria-hidden
            className="absolute inset-0 bg-cover bg-center"
            style={{
              backgroundImage: `url(${asset("/fallback/blackhole.webp")})`,
              opacity: step === N - 1 ? 0 : 1,
              transition: "opacity 1.6s cubic-bezier(0.22,1,0.36,1)",
            }}
          />
        )}

        <p className="sr-only">
          Project 02. A scroll-driven fall into a black hole, where each ring reveals one layer of the system.
        </p>

        {/* captions: real text, lit by scroll */}
        <ol className="ae-caps-wrap absolute inset-0">
          {AETHER_STEPS.map((s, i) =>
            i < N - 1 ? (
              <li
                key={s.key}
                ref={(el) => {
                  capRefs.current[i] = el;
                }}
                className="ae-cap absolute inset-x-6 bottom-[12svh] max-w-[30rem] opacity-0 will-change-[opacity,filter] md:inset-x-auto md:bottom-auto md:left-[max(2rem,calc((100vw-80rem)/2+2rem))] md:top-1/2 md:-translate-y-1/2"
                style={{ opacity: i === 0 ? 1 : 0 }}
              >
                <p className="ae-caps">
                  <span className="tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                  <span className="mx-3 inline-block h-px w-6 translate-y-[-0.25em] bg-[#8e8fb8]/50 align-middle" />
                  {s.label} · {s.layer}
                </p>
                <p className="mt-5 text-[clamp(1.3rem,2.4vw,2rem)] font-light leading-[1.3] tracking-[-0.01em] text-[#eff2ff]">
                  {s.text}
                </p>
              </li>
            ) : (
              <li
                key={s.key}
                ref={(el) => {
                  capRefs.current[i] = el;
                }}
                className="ae-cap absolute inset-0 grid place-items-center px-6 text-center opacity-0"
                style={{ opacity: 0 }}
              >
                <div>
                  <p className="ae-caps">Project 02</p>
                  <h2
                    id="aether-title"
                    aria-label="Aether OS"
                    className="mt-6 text-[clamp(3.2rem,11vw,9rem)] font-light leading-none tracking-[0.06em] text-[#eff2ff]"
                  >
                    <span className="glint" data-text="ΛETHER" data-glint={glint && !reduced ? "on" : "off"}>
                      ΛETHER
                    </span>{" "}
                    <span className="text-[0.42em] tracking-[0.2em] text-[#8e8fb8]">OS</span>
                  </h2>
                  <p className="mx-auto mt-7 max-w-md text-[1.02rem] font-light text-[#eff2ff]/80">{last.text}</p>
                  <div className="mt-9 flex flex-wrap justify-center gap-3">
                    <MaybeLink
                      href={LINKS.aetherRepo}
                      className="inline-flex h-11 items-center gap-2 rounded-full border border-[#979aea]/35 px-5 text-[0.88rem] font-normal text-[#eff2ff] transition-[border-color,background-color] duration-700 hover:border-[#abdcf6]/70 hover:bg-white/[0.03] aria-disabled:opacity-50"
                    >
                      GitHub <span aria-hidden>↗</span>
                    </MaybeLink>
                    <MaybeLink
                      href={LINKS.aetherCaseStudy}
                      className="inline-flex h-11 items-center gap-2 rounded-full px-5 text-[0.88rem] font-normal text-[#8e8fb8] transition-colors duration-700 hover:text-[#eff2ff] aria-disabled:opacity-50"
                    >
                      Case study
                    </MaybeLink>
                  </div>
                </div>
              </li>
            ),
          )}
        </ol>

        {/* step indicator */}
        <nav
          aria-label="ΛETHER steps"
          className="js-only absolute right-4 top-1/2 -translate-y-1/2 md:right-[max(1.5rem,calc((100vw-80rem)/2+1.5rem))]"
        >
          <ol className="flex flex-col gap-1">
            {AETHER_STEPS.map((s, i) => (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  aria-current={step === i ? "step" : undefined}
                  aria-label={`Step ${i + 1}: ${s.label}`}
                  className="group relative flex items-center justify-end gap-3 py-1.5 pl-2"
                >
                  <span
                    className={`ae-caps pointer-events-none absolute right-full mr-1 hidden whitespace-nowrap transition-opacity duration-700 md:inline ${
                      step === i ? "opacity-100" : "opacity-0 group-hover:opacity-60"
                    }`}
                  >
                    {s.label}
                  </span>
                  <span
                    className={`ae-caps tabular-nums transition-colors duration-700 ${step === i ? "!text-[#eff2ff]" : "opacity-50"}`}
                  >
                    {i + 1}
                  </span>
                  <span
                    className={`block h-px transition-all duration-700 ${step === i ? "w-6 bg-[#eff2ff]" : "w-3 bg-[#8e8fb8]/40"}`}
                  />
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <p className="ae-caps js-only absolute bottom-6 left-1/2 hidden -translate-x-1/2 opacity-60 md:block" aria-hidden>
          scroll · or use ↑ ↓
        </p>
      </div>
    </section>
  );
}
