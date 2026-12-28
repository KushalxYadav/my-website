"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { AETHER_STEPS, asset, LINKS } from "@/lib/content";
import { useSmoothScroll } from "@/components/providers/SmoothScroll";
import { CONFIG } from "./config";
import { cameraAt, holdCentre, STEPS, timelineAt } from "./timeline";
import { createGovernor, type Governor } from "./scroll";
import type { Engine } from "./engine";

const CAPTIONS = AETHER_STEPS.slice(0, 6);
const LAYER = ["services", "shell", "glass", "protocol", "compositor", "kernel"];
const FINAL = AETHER_STEPS[6];

/** Each word in its own span: the canvas reads the browser's exact glyph positions from these. */
function Words({ text }: { text: string }) {
  const parts = text.split(" ");
  return (
    <>
      {parts.map((w, i) => (
        <Fragment key={i}>
          <span data-w="">{w}</span>
          {i < parts.length - 1 ? " " : null}
        </Fragment>
      ))}
    </>
  );
}

type Mode = "pending" | "live" | "reduced" | "static";

function canRunGPU() {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (new URLSearchParams(location.search).has("lowgpu")) return false;
  if (nav.connection?.saveData) return false;
  if ((nav.hardwareConcurrency ?? 8) <= 2 || (nav.deviceMemory ?? 8) <= 2) return false;
  if ("gpu" in navigator) return true;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ok = !!gl && !!gl.getExtension("EXT_color_buffer_float");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return ok;
  } catch {
    return false;
  }
}

export default function AetherSection({ debug = false }: { debug?: boolean }) {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backRef = useRef<HTMLDivElement>(null);
  const capRefs = useRef<(HTMLLIElement | null)[]>([]);
  const wordmarkRef = useRef<HTMLHeadingElement>(null);
  const subRef = useRef<HTMLDivElement>(null);
  const statsRef = useRef<HTMLPreElement>(null);
  const govRef = useRef<Governor | null>(null);
  const [mode, setMode] = useState<Mode>("pending");
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState(0);
  const { scrollTo, getLenis } = useSmoothScroll();

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setMode(!canRunGPU() ? "static" : reduced ? "reduced" : "live");
  }, []);

  // scroll governor (all modes: it also drives the plain caption fades)
  useEffect(() => {
    if (mode === "pending") return;
    const gov = createGovernor({
      section: sectionRef.current!,
      getLenis,
      reduced: mode !== "live",
      scrollTo: (y, o) => scrollTo(y, o),
    });
    govRef.current = gov;
    if (debug) (window as unknown as { __aether?: Governor }).__aether = gov; // /aether-test only: lets tests read P
    return () => {
      gov.destroy();
      govRef.current = null;
    };
  }, [mode, getLenis, scrollTo, debug]);

  // engine + scene (lazy, behind the loader line)
  useEffect(() => {
    if (mode !== "live" && mode !== "reduced") return;
    let cancelled = false;
    let engine: Engine | null = null;
    let raf = 0;
    let visible = false;
    let started = false;
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    let scene: Awaited<ReturnType<typeof import("./scene")["createScene"]>> | null = null;
    const animate = mode === "live";
    const query = new URLSearchParams(location.search);

    const rebuild = () => {
      if (!scene || !stageRef.current) return;
      scene.build(stageRef.current, capRefs.current.filter(Boolean) as HTMLElement[], wordmarkRef.current!, animate);
    };

    const start = async () => {
      started = true;
      const [{ createEngine }, { createScene, loadFonts }] = await Promise.all([import("./engine"), import("./scene")]);
      if (cancelled) return;
      try {
        await document.fonts?.load('300 32px "Inter Variable"');
        await document.fonts?.load('500 12px "Inter Variable"');
        const base = asset("");
        const [e, fonts] = await Promise.all([
          createEngine(canvasRef.current!, { base, forceWebGL: query.has("webgl"), onProgress: (p) => !cancelled && setProgress(p * 0.9) }),
          loadFonts(base),
        ]);
        if (cancelled) return e.destroy();
        engine = e;
        scene = createScene(e, fonts);
        rebuild();
        setProgress(1);
        loop(performance.now());
      } catch (err) {
        console.error(err);
        if (!cancelled) setMode("static");
      }
    };

    let last = performance.now();
    let lastP = -1;
    let framePresented = false;
    let lastStats = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!engine || !scene || !stageRef.current) return;
      if (!visible || document.hidden) return;
      const P = govRef.current?.P ?? 0; // stepped once per frame by the DOM loop
      const w = stageRef.current.clientWidth, h = stageRef.current.clientHeight;
      const tl = timelineAt(animate ? P : 1.45, !animate);
      const camP = animate ? P : 1.45;
      const changed = Math.abs(P - lastP) > 1e-5;
      lastP = P;
      // reduced motion: one high-quality still, no camera move, no particles
      if (!animate) {
        if (!framePresented) {
          engine.setFrame({ cam: cameraAt(camP, w / h, w < 768, true), stars: tl.stars, disk: tl.disk, lens: 0, lensPos: 0, ring: tl.ring, horizon: tl.horizon, core: 0, fade: 1, scrim: 0.5 }, true);
          void engine.renderStill(32).then(() => { if (!cancelled) setReady(true); });
          framePresented = true;
        }
        return;
      }
      // the scrim follows the active caption's real layout box (plus a margin), so only the text's background darkens
      const lights = tl.captionLight.map((l, i) => Math.max(0, l * (1 - tl.captionDissolve[i] * 1.6)));
      let ai = 0;
      for (let i = 1; i < lights.length; i++) if (lights[i] > lights[ai]) ai = i;
      const cap = capRefs.current[ai];
      let scrimRect: [number, number, number, number] = [0, 0, 0, 0];
      if (cap) {
        const sr = stageRef.current.getBoundingClientRect();
        const r = cap.getBoundingClientRect();
        const pad = 28;
        scrimRect = [(r.left - sr.left - pad) / w, (r.top - sr.top - pad) / h, (r.right - sr.left + pad) / w, (r.bottom - sr.top + pad) / h];
      }
      engine.setFrame(
        { cam: cameraAt(P, w / h, w < 768), stars: tl.stars, disk: tl.disk, lens: tl.lens, lensPos: tl.lensPos, ring: tl.ring, horizon: tl.horizon, core: tl.core, fade: tl.fade, scrim: lights[ai], scrimRect },
        changed,
      );
      scene.update(tl, cameraAt(P, w / h, w < 768), [w, h]);
      engine.render(dt);
      if (!framePresented) {
        framePresented = true;
        setReady(true);
      }
      if (debug && statsRef.current && now - lastStats > 250) {
        lastStats = now;
        const i = engine.info();
        statsRef.current.textContent = `${i.backend}  ${i.width}×${i.height}@${i.dpr}x  ${i.ms.toFixed(1)}ms  spp ${Math.min(i.samples, CONFIG.render.accumSamples)}  quality ${i.quality}  P ${P.toFixed(3)}`;
      }
    };

    const io = new IntersectionObserver(
      ([en]) => {
        visible = en.isIntersecting;
        if (visible && !started) start();
      },
      { rootMargin: "150% 0px 150% 0px" },
    );
    io.observe(sectionRef.current!);
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        engine?.resize();
        rebuild();
        framePresented = false;
      }, 200);
    };
    window.addEventListener("resize", onResize);
    // StrictMode mounts effects twice in dev: never build a second renderer on the same canvas
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", onResize);
      clearTimeout(resizeTimer);
      scene?.clear();
      engine?.destroy();
    };
  }, [mode, debug]);

  // DOM side every frame: plain fades in reduced/static mode, sub + links, step indicator
  useEffect(() => {
    if (mode === "pending") return;
    const plain = mode !== "live";
    let raf = 0;
    let lastStep = -1;
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const gov = govRef.current;
      if (!gov) return;
      gov.update(dt); // the one place the animation position advances
      const P = gov.P;
      const tl = timelineAt(P, plain);
      capRefs.current.forEach((el, i) => {
        if (!el) return;
        const o = tl.captionLight[i];
        el.style.opacity = o.toFixed(3);
      });
      // plain modes: the backdrop is a still, so the finale's fade to black is a plain opacity fade
      if (backRef.current) backRef.current.style.opacity = plain ? tl.fade.toFixed(3) : "1";
      if (wordmarkRef.current) wordmarkRef.current.style.opacity = plain ? String(tl.wordmarkFocus) : "0";
      if (subRef.current) {
        subRef.current.style.opacity = tl.sub.toFixed(3);
        subRef.current.style.filter = plain || tl.sub > 0.995 ? "none" : `blur(${((1 - tl.sub) * 6).toFixed(2)}px)`;
        subRef.current.style.visibility = tl.sub < 0.002 ? "hidden" : "visible";
      }
      const s = Math.min(STEPS - 1, Math.max(0, Math.round(P - 0.45)));
      if (s !== lastStep) {
        lastStep = s;
        setStep(s);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode]);

  // keyboard: arrows / Page keys / space move exactly one step while pinned
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if ((e.target as HTMLElement).closest("input,textarea,select,[contenteditable],.lil-gui")) return;
      const gov = govRef.current;
      if (!gov || !gov.pinned()) return;
      const fwd = e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && !e.shiftKey);
      const back = e.key === "ArrowUp" || e.key === "PageUp" || (e.key === " " && e.shiftKey);
      if (!fwd && !back) return;
      // the step whose HOLD zone is nearest to where we are now
      let cur = 0;
      for (let i = 0; i < STEPS; i++) if (Math.abs(holdCentre(i) - gov.raw) < Math.abs(holdCentre(cur) - gov.raw)) cur = i;
      if (fwd && cur < STEPS - 1) {
        e.preventDefault();
        gov.goToStep(cur + 1);
      } else if (back && cur > 0) {
        e.preventDefault();
        gov.goToStep(cur - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // lil-gui on /aether-test
  useEffect(() => {
    if (!debug) return;
    let gui: { destroy: () => void } | null = null;
    import("./gui").then(({ createGui }) => {
      gui = createGui({
        onSpeed: () => {
          if (sectionRef.current) sectionRef.current.style.height = `${STEPS * CONFIG.speed.stepLength + 100}vh`;
          govRef.current?.rebuild();
        },
        onRebuild: () => window.dispatchEvent(new Event("resize")),
      });
    });
    return () => gui?.destroy();
  }, [debug]);

  const live = mode === "live" || mode === "reduced";

  return (
    <section
      ref={sectionRef}
      id="aether"
      aria-labelledby="aether-title"
      className="aether relative bg-black"
      style={{ height: `${STEPS * CONFIG.speed.stepLength + 100}vh` }}
    >
      <div ref={stageRef} className="aether-stage sticky top-0 h-[100svh] overflow-hidden bg-black">
        <div ref={backRef} className="absolute inset-0">
          {live && (
            <canvas
              ref={canvasRef}
              aria-hidden
              className="absolute inset-0 h-full w-full"
            />
          )}
          {/* Reveal the rendered frame through the still, without a dip to black. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 transition-opacity duration-700 ease-out motion-reduce:transition-none"
            style={{ opacity: ready ? 0 : 1 }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={asset("/aether/still-4k.webp")}
              alt=""
              className="absolute inset-0 h-full w-full object-cover object-[62%_50%]"
            />
            <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(0,0,0,0.85)_0%,transparent_55%)] md:bg-[linear-gradient(90deg,rgba(0,0,0,0.9)_0%,rgba(0,0,0,0.6)_30%,transparent_60%)]" />
          </div>
        </div>

        <div className="js-only absolute inset-x-5 top-6 z-10 flex items-center justify-between text-[0.8rem] text-white/85 md:inset-x-12 md:top-10">
          <a href="#work" className="hover:text-white">↑ All projects</a>
          <span className="scene-number folio-label">02 / ΛETHER OS</span>
          <a href="#about" className="hover:text-white">Skip to about ↓</a>
        </div>

        {/* preloader: a thin lavender line */}
        {live && !ready && (
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-[#8e8fb8]/10">
            <div className="h-full bg-[#979aea] transition-[width] duration-300 ease-out" style={{ width: `${(progress * 100).toFixed(1)}%` }} />
          </div>
        )}

        {/* The captions as real text: read by screen readers and search engines; their layout positions the canvas glyphs */}
        <p className="sr-only">Project 02. Aether OS, my Linux desktop. Each layer of the desktop falls into a black hole as you scroll.</p>
        <ol
          className="ae-caps-wrap pointer-events-none absolute inset-0 transition-opacity duration-700 ease-out motion-reduce:transition-none"
          style={{ opacity: mode === "live" && ready ? 0 : 1 }}
        >
          {CAPTIONS.map((s, i) => (
            <li
              key={s.key}
              ref={(el) => {
                capRefs.current[i] = el;
              }}
              className="ae-cap ae-ghost absolute left-6 right-10 bottom-[10svh] max-w-[30rem] md:inset-x-auto md:bottom-auto md:left-[max(2rem,calc((100vw-80rem)/2+2rem))] md:top-1/2 md:-translate-y-1/2"
              style={{ opacity: 0 }}
            >
              <p className="font-[500] text-[0.6875rem] uppercase tracking-[0.28em] text-[#8e8fb8]" style={{ fontFamily: '"Inter Variable", Inter, sans-serif' }}>
                <span className="sr-only">Step {i + 1}, </span>
                <Words text={`${String(i + 1).padStart(2, "0")} · ${LAYER[i]}`} />
              </p>
              <p
                className="mt-5 text-[clamp(1.25rem,2.3vw,1.95rem)] font-[300] leading-[1.32] tracking-[-0.01em] text-[#eff2ff]"
                style={{ fontFamily: '"Inter Variable", Inter, sans-serif' }}
              >
                <Words text={s.text} />
              </p>
            </li>
          ))}
        </ol>

        {/* Finale */}
        <div className="ae-finale absolute inset-0 grid place-items-center px-10 text-center md:px-6">
          <div>
            <h2
              id="aether-title"
              ref={wordmarkRef}
              aria-label="Aether OS"
              className="ae-ghost text-[clamp(3.2rem,11vw,9rem)] font-[300] leading-none tracking-[0.06em] text-[#eff2ff]"
              style={{ opacity: 0, fontFamily: '"Inter Variable", Inter, sans-serif' }}
            >
              <span data-w="">ΛETHER</span> <span data-w="" className="text-[0.42em] tracking-[0.2em] text-[#8e8fb8]">OS</span>
            </h2>
            <div ref={subRef} style={{ opacity: 0, visibility: "hidden" }}>
              <p className="mx-auto mt-7 max-w-md text-balance text-[1.02rem] font-light text-[#eff2ff]/80" style={{ fontFamily: '"Inter Variable", Inter, sans-serif' }}>
                {FINAL.text}
              </p>
              <div className="mt-9 flex flex-wrap justify-center gap-3" style={{ fontFamily: '"Inter Variable", Inter, sans-serif' }}>
                {LINKS.aetherRepo && <AeLink href={LINKS.aetherRepo} strong>
                  GitHub <span aria-hidden className="font-sans">↗</span>
                </AeLink>}
                {LINKS.aetherCaseStudy && <AeLink href={LINKS.aetherCaseStudy}>
                  Design notes <span aria-hidden>→</span>
                </AeLink>}
                <a href="#about" className="btn btn-ghost">About me ↓</a>
              </div>
            </div>
          </div>
        </div>

        {/* Step indicator 01–07 */}
        <nav aria-label="ΛETHER steps" className="js-only absolute right-2 top-1/2 -translate-y-1/2 md:right-[max(1.5rem,calc((100vw-80rem)/2+1.5rem))]">
          <ol className="flex flex-col gap-1">
            {AETHER_STEPS.map((s, i) => (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => govRef.current?.goToStep(i)}
                  aria-current={step === i ? "step" : undefined}
                  aria-label={`Step ${i + 1}: ${s.label}`}
                  className="group relative flex items-center justify-end gap-3 py-1.5 pl-2"
                >
                  <span className={`ae-caps pointer-events-none absolute right-full mr-1 hidden whitespace-nowrap transition-opacity duration-700 md:inline ${step === i ? "opacity-100" : "opacity-0 group-hover:opacity-60"}`}>
                    {s.label}
                  </span>
                  <span className={`ae-caps tabular-nums transition-colors duration-700 ${step === i ? "!text-[#eff2ff]" : "opacity-50"}`}>{String(i + 1).padStart(2, "0")}</span>
                  <span className={`hidden h-px transition-all md:block duration-700 ${step === i ? "w-6 bg-[#eff2ff]" : "w-3 bg-[#8e8fb8]/40"}`} />
                </button>
              </li>
            ))}
          </ol>
        </nav>

        {debug && <pre ref={statsRef} className="absolute bottom-3 left-3 z-10 rounded bg-black/70 px-2 py-1 font-mono text-[11px] text-[#8e8fb8]" />}
      </div>
    </section>
  );
}

function AeLink({ href, strong = false, children }: { href: string | null; strong?: boolean; children: React.ReactNode }) {
  const cls = strong
    ? "inline-flex h-11 items-center gap-2 rounded-full border border-[#979aea]/35 px-5 text-[0.88rem] text-[#eff2ff] transition-[border-color,background-color] duration-700 hover:border-[#abdcf6]/70 hover:bg-white/[0.03]"
    : "inline-flex h-11 items-center gap-2 rounded-full px-5 text-[0.88rem] text-[#8e8fb8] transition-colors duration-700 hover:text-[#eff2ff]";
  if (!href)
    return (
      <span className={`${cls} cursor-not-allowed opacity-50`} aria-disabled="true" title="Link coming soon">
        {children}
        <span className="sr-only"> (coming soon)</span>
      </span>
    );
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {children}
    </a>
  );
}
