"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { AETHER_STEPS, asset, LINKS } from "@/lib/content";
import { isLowEnd } from "@/lib/gpu";
import { useSmoothScroll } from "@/components/providers/SmoothScroll";
import { AE, TL } from "./config";
import { cameraAt, captionLight, frameAt, project, scrimAt, smooth, type Cam } from "./timeline";
import type { Engine } from "./engine";

gsap.registerPlugin(ScrollTrigger);

const N = AETHER_STEPS.length; // 7
const CAPTIONS = AETHER_STEPS.slice(0, 6);
const LAYER_LABEL = ["services", "shell", "glass", "protocol", "compositor", "kernel"];
const FINAL = AETHER_STEPS[6];

/** Each word in its own span so the canvas can redraw the exact DOM layout. */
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

type Mode = "pending" | "webgl" | "reduced" | "static";

function hasWebGL2() {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2");
    if (!gl) return false;
    const ok = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return ok;
  } catch {
    return false;
  }
}

export default function AetherSection({ debug = false }: { debug?: boolean }) {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const capRefs = useRef<(HTMLDivElement | null)[]>([]);
  const wordmarkRef = useRef<HTMLParagraphElement>(null);
  const glintRef = useRef<HTMLSpanElement>(null);
  const subRef = useRef<HTMLDivElement>(null);
  const debugRef = useRef<HTMLPreElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const targetP = useRef(0);
  const P = useRef(0);
  const [mode, setMode] = useState<Mode>("pending");
  const [step, setStep] = useState(0);
  const { scrollTo } = useSmoothScroll();

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const forceStatic = new URLSearchParams(location.search).has("lowgpu");
    if (forceStatic || isLowEnd() || !hasWebGL2()) setMode("static");
    else setMode(reduced ? "reduced" : "webgl");
  }, []);

  // scroll → target step position (0..7)
  useEffect(() => {
    const st = ScrollTrigger.create({
      trigger: sectionRef.current!,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (s) => (targetP.current = s.progress * N),
      onRefresh: (s) => (targetP.current = s.progress * N),
    });
    return () => st.kill();
  }, []);

  // engine (lazy) + particle sampling
  useEffect(() => {
    if (mode !== "webgl" && mode !== "reduced") return;
    const animate = mode === "webgl";
    let cancelled = false;
    let engine: Engine | null = null;
    let visible = false;
    let resampleTimer: ReturnType<typeof setTimeout> | undefined;

    const layout = () => {
      const st = stageRef.current!;
      const w = st.clientWidth;
      const h = st.clientHeight;
      return { w, h, aspect: w / h, mobile: w < 768 };
    };

    const resample = async () => {
      if (!engine || !animate) return;
      await document.fonts?.ready;
      await Promise.all([
        document.fonts?.load('300 32px "Inter Variable"'),
        document.fonts?.load('500 12px "Inter Variable"'),
      ]).catch(() => {});
      if (cancelled || !engine) return;
      const { sampleText } = await import("./textSampler");
      const { w, h, aspect, mobile } = layout();
      const stage = stageRef.current!;
      for (let i = 0; i < 7; i++) {
        const el = i < 6 ? capRefs.current[i] : wordmarkRef.current;
        if (!el) continue;
        const sc = i < 6 ? cameraAt(i + TL.swap, aspect, mobile) : cameraAt(6.7, aspect, mobile);
        const hole = project(sc, [0, 0, 0], w, h);
        const data = sampleText(el, stage, {
          maxParticles: i < 6 ? AE.maxParticlesPerCaption : AE.maxParticlesWordmark,
          towards: i < 6 ? hole : [w / 2, h / 2],
          seed: 101 + i * 7,
        });
        engine.setParticles(i, data);
        // yield so sampling never blocks scrolling
        await new Promise((r) => setTimeout(r, 0));
        if (cancelled) return;
      }
    };

    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting;
        if (visible && !engine) {
          import("./engine").then(({ createEngine }) => {
            if (cancelled || !canvasRef.current || engine) return;
            try {
              const q = new URLSearchParams(location.search).get("q");
              engine = createEngine(canvasRef.current, { animate, quality: q ? Number(q) : undefined });
              engineRef.current = engine;
              if (!animate) {
                const { aspect, mobile } = layout();
                // a single still frame, disk lit
                engine.setState({ frame: frameAt(1.5), cam: cameraAt(1.5, aspect, mobile, true), swapCams: [] });
              }
              engine.setActive(visible);
              resample();
            } catch {
              setMode("static");
            }
          });
        }
        engine?.setActive(visible);
      },
      { rootMargin: "100% 0px 100% 0px" },
    );
    io.observe(sectionRef.current!);

    const onResize = () => {
      clearTimeout(resampleTimer);
      resampleTimer = setTimeout(() => {
        if (!animate && engine) {
          const { aspect, mobile } = layout();
          engine.setState({ frame: frameAt(1.5), cam: cameraAt(1.5, aspect, mobile, true), swapCams: [] });
        }
        resample();
      }, 250);
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelled = true;
      clearTimeout(resampleTimer);
      io.disconnect();
      window.removeEventListener("resize", onResize);
      engine?.destroy();
      engineRef.current = null;
    };
  }, [mode]);

  // per frame: P smoothing, DOM captions, engine state
  useEffect(() => {
    if (mode === "pending") return;
    const plain = mode !== "webgl"; // reduced motion / static: plain fades
    let raf = 0;
    let last = performance.now();
    let lastStep = -1;
    let lastDebug = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const k = plain ? 1 : 1 - Math.exp(-dt * 7);
      P.current += (targetP.current - P.current) * k;
      if (Math.abs(targetP.current - P.current) < 1e-4) P.current = targetP.current;
      const p = P.current;
      const f = TL.finale;

      // captions: gain light (focus pull), then hand off to particles at the swap point
      capRefs.current.forEach((el, i) => {
        if (!el) return;
        const o = captionLight(i, p, plain);
        el.style.opacity = o.toFixed(3);
        el.style.filter = plain || o > 0.995 ? "none" : `blur(${((1 - o) * 9).toFixed(2)}px)`;
        el.style.visibility = o < 0.002 ? "hidden" : "visible";
      });
      // reduced motion / still image: darken the picture behind the caption with CSS instead
      if (plain && scrimRef.current) scrimRef.current.style.opacity = scrimAt(p, true).toFixed(3);
      // wordmark: assembled by particles, then the DOM text takes over and one glint passes
      const wm = wordmarkRef.current;
      if (wm) {
        const o = plain ? smooth(6.2, 6.6, p) : p >= f.assemble[1] ? 1 : 0;
        wm.style.opacity = String(o);
        wm.style.visibility = o < 0.002 ? "hidden" : "visible";
      }
      const g = glintRef.current;
      if (g) {
        const t = smooth(f.glint[0], f.glint[1], p);
        g.style.backgroundPosition = `${(130 - 160 * t).toFixed(1)}% 0`;
        g.style.opacity = !plain && t > 0 && t < 1 ? "1" : "0";
      }
      const sub = subRef.current;
      if (sub) {
        const o = smooth(f.sub[0], f.sub[1], p);
        sub.style.opacity = o.toFixed(3);
        sub.style.filter = plain || o > 0.995 ? "none" : `blur(${((1 - o) * 6).toFixed(2)}px)`;
        sub.style.visibility = o < 0.002 ? "hidden" : "visible";
      }
      if (plain && canvasRef.current) canvasRef.current.style.opacity = String(1 - smooth(f.fade[0], f.fade[1], p));

      const s = Math.min(N - 1, Math.max(0, Math.floor(p)));
      if (s !== lastStep) {
        lastStep = s;
        setStep(s);
      }

      const engine = engineRef.current;
      const stage = stageRef.current;
      if (engine && stage && !plain) {
        const w = stage.clientWidth;
        const h = stage.clientHeight;
        const aspect = w / h;
        const mobile = w < 768;
        const swapCams: Cam[] = [];
        for (let i = 0; i < 6; i++) swapCams.push(cameraAt(i + TL.swap, aspect, mobile));
        swapCams.push(cameraAt(6.7, aspect, mobile));
        engine.setState({ frame: frameAt(p), cam: cameraAt(p, aspect, mobile), swapCams });
      }
      if (debug && debugRef.current && now - lastDebug > 250 && engine) {
        lastDebug = now;
        const i = engine.info();
        debugRef.current.textContent = `P ${p.toFixed(2)}  fps ${i.fps.toFixed(0)}  steps ${i.steps}  scale ${i.scale}  particles ${i.particles}`;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode, debug]);

  // keyboard: jump between the 7 steps while the scene is pinned
  const goTo = (i: number) => {
    const el = sectionRef.current!;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const range = el.offsetHeight - window.innerHeight;
    const at = i === N - 1 ? 6.98 : i + 0.3;
    scrollTo(top + (at / N) * range, { immediate: mode !== "webgl" });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if ((e.target as HTMLElement).closest("input,textarea,select,[contenteditable]")) return;
      const el = sectionRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (!(r.top <= 1 && r.bottom >= window.innerHeight - 1)) return;
      const fwd = e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && !e.shiftKey);
      const back = e.key === "ArrowUp" || e.key === "PageUp" || (e.key === " " && e.shiftKey);
      const cur = Math.min(N - 1, Math.max(0, Math.floor(targetP.current + 0.05)));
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

  return (
    <section
      ref={sectionRef}
      id="aether"
      aria-labelledby="aether-title"
      className="aether relative bg-black"
      style={{ height: `${AE.sectionVh}vh` }}
    >
      <div ref={stageRef} className="aether-stage sticky top-0 h-[100svh] overflow-hidden bg-black">
        {(mode === "webgl" || mode === "reduced") && <canvas ref={canvasRef} aria-hidden className="absolute inset-0 h-full w-full" />}
        {mode === "static" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={asset("/fallback/blackhole.webp")}
            alt=""
            aria-hidden
            className="absolute inset-0 h-full w-full object-cover object-[64%_50%]"
            style={{ transition: "opacity 1.6s cubic-bezier(0.22,1,0.36,1)", opacity: step === N - 1 ? 0 : 1 }}
          />
        )}

        {mode !== "webgl" && (
          <div
            ref={scrimRef}
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,rgba(0,0,0,0.88)_0%,rgba(0,0,0,0.55)_32%,transparent_55%)] opacity-0 md:bg-[linear-gradient(90deg,rgba(0,0,0,0.9)_0%,rgba(0,0,0,0.7)_28%,rgba(0,0,0,0.25)_46%,transparent_60%)]"
          />
        )}

        {/* Real text for screen readers and search engines, in reading order */}
        <div className="sr-only">
          <h2 id="aether-title">ΛETHER OS</h2>
          <p>Project 02. A scroll-driven fall into a black hole, where each layer of the system falls in turn.</p>
          <ol>
            {CAPTIONS.map((s, i) => (
              <li key={s.key}>
                {s.label}, {LAYER_LABEL[i]}: {s.text}
              </li>
            ))}
          </ol>
        </div>

        {/* Visual captions (the canvas takes over when they break into particles) */}
        <div aria-hidden className="ae-caps-wrap pointer-events-none absolute inset-0">
          {CAPTIONS.map((s, i) => (
            <div
              key={s.key}
              ref={(el) => {
                capRefs.current[i] = el;
              }}
              className="ae-cap absolute inset-x-6 bottom-[9svh] max-w-[30rem] md:inset-x-auto md:bottom-auto md:left-[max(2rem,calc((100vw-80rem)/2+2rem))] md:top-1/2 md:-translate-y-1/2"
              style={{ opacity: 0, visibility: "hidden" }}
            >
              <p className="ae-caps whitespace-nowrap">
                <Words text={`${String(i + 1).padStart(2, "0")} · ${LAYER_LABEL[i]}`} />
              </p>
              <p className="mt-5 text-[clamp(1.25rem,2.3vw,1.95rem)] font-light leading-[1.32] tracking-[-0.01em] text-[#eff2ff]">
                <Words text={s.text} />
              </p>
            </div>
          ))}
        </div>

        {/* Finale */}
        <div className="absolute inset-0 grid place-items-center px-6 text-center">
          <div>
            <p
              ref={wordmarkRef}
              aria-hidden
              className="relative text-[clamp(3.2rem,11vw,9rem)] font-light leading-none tracking-[0.06em] text-[#eff2ff]"
              style={{ opacity: 0, visibility: "hidden" }}
            >
              <span data-w="">ΛETHER</span> <span data-w="" className="text-[0.42em] tracking-[0.2em] text-[#8e8fb8]">OS</span>
              <span
                ref={glintRef}
                aria-hidden
                className="js-only pointer-events-none absolute inset-0 bg-clip-text text-transparent"
                style={{
                  backgroundImage: "linear-gradient(105deg, transparent 42%, rgba(231,243,251,0.95) 50%, transparent 58%)",
                  backgroundSize: "250% 100%",
                  backgroundPosition: "130% 0",
                  WebkitBackgroundClip: "text",
                  opacity: 0,
                }}
              >
                ΛETHER <span className="text-[0.42em] tracking-[0.2em]">OS</span>
              </span>
            </p>
            <div ref={subRef} className="ae-cap" style={{ opacity: 0, visibility: "hidden" }}>
              <p className="mx-auto mt-7 max-w-md text-[1.02rem] font-light text-[#eff2ff]/80">{FINAL.text}</p>
              <div className="mt-9 flex flex-wrap justify-center gap-3">
                <AeLink href={LINKS.aetherRepo} strong>
                  GitHub <span aria-hidden>↗</span>
                </AeLink>
                <AeLink href={LINKS.aetherCaseStudy}>
                  Case study <span aria-hidden>→</span>
                </AeLink>
              </div>
            </div>
          </div>
        </div>

        {/* Step indicator */}
        <nav aria-label="ΛETHER steps" className="js-only absolute right-4 top-1/2 -translate-y-1/2 md:right-[max(1.5rem,calc((100vw-80rem)/2+1.5rem))]">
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
                  <span className={`ae-caps tabular-nums transition-colors duration-700 ${step === i ? "!text-[#eff2ff]" : "opacity-50"}`}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className={`block h-px transition-all duration-700 ${step === i ? "w-6 bg-[#eff2ff]" : "w-3 bg-[#8e8fb8]/40"}`} />
                </button>
              </li>
            ))}
          </ol>
        </nav>

        {debug && (
          <pre ref={debugRef} className="absolute left-3 top-3 z-10 rounded bg-black/60 px-2 py-1 font-mono text-[11px] text-[#8e8fb8]" />
        )}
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
