// Ties the timeline to the engine: MSDF captions (display space) and their particles (HDR).
import { CONFIG, TEXT_WHITE } from "./config";
import { cameraAt, holdCentre, project, smooth, zones, type Cam, type Timeline } from "./timeline";
import { buildTextMeshes, layoutFromDOM, loadAtlas, sampleParticles, type Fonts } from "./text";
import { createParticles, type Particles } from "./particles";
import { invertToneMap } from "./tonemap";
import type { Engine } from "./engine";

type Slot = {
  text: ReturnType<typeof buildTextMeshes>;
  particles: Particles | null;
  swapCam: Cam;
};

export async function loadFonts(base: string): Promise<Fonts> {
  const [light, medium, greek] = await Promise.all([loadAtlas(base, "inter-300"), loadAtlas(base, "inter-500"), loadAtlas(base, "inter-300-greek")]);
  return { light, medium, greek };
}

const hex = (c: [number, number, number]) => "#" + c.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");

export function createScene(engine: Engine, fonts: Fonts) {
  let slots: Slot[] = [];
  const restCache = new Map<string, [number, number, number]>();
  const restColor = (rgb: [number, number, number]) => {
    const key = hex(rgb) + CONFIG.render.toneMapping + CONFIG.render.exposure;
    if (!restCache.has(key)) restCache.set(key, invertToneMap(hex(rgb), CONFIG.render.toneMapping, CONFIG.render.exposure));
    return restCache.get(key)!;
  };

  const clear = () => {
    for (const s of slots) {
      s.text.meshes.forEach((m) => engine.overlayScene.remove(m));
      s.text.meshes.forEach((m) => {
        m.geometry.dispose();
        (m.material as { dispose: () => void }).dispose();
      });
      s.particles?.meshes.forEach((m) => engine.hdrScene.remove(m));
      s.particles?.dispose();
    }
    slots = [];
  };

  /** (Re)build from the DOM layout. Call after fonts are ready and on resize. */
  const build = (stage: HTMLElement, captions: HTMLElement[], wordmark: HTMLElement, withParticles: boolean) => {
    clear();
    const w = stage.clientWidth, h = stage.clientHeight;
    const mobile = w < 768;
    const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.render.maxDpr);
    const z = zones();
    const els = [...captions, wordmark];
    els.forEach((el, i) => {
      const glyphs = layoutFromDOM(el, stage, fonts);
      const finale = i === 6;
      const swapP = finale ? 6 + CONFIG.finale.assemble[1] : i + z.appear + z.hold;
      const cam = cameraAt(swapP, w / h, mobile);
      const hole = project(cam, [0, 0, 0], w, h);
      const data = withParticles
        ? sampleParticles(glyphs, {
            target: finale ? CONFIG.particles.wordmark : CONFIG.particles.perCaption,
            towards: finale ? [w / 2, h / 2] : hole,
            seed: 7 + i * 131,
            restColor,
          })
        : null;
      const span: [number, number] = glyphs.length ? [Math.min(...glyphs.map((g) => g.x)), Math.max(...glyphs.map((g) => g.x + g.w))] : [0, 1];
      const delays = data?.glyphDelay ?? new Float32Array(glyphs.length);
      const text = buildTextMeshes(glyphs, delays, { dpr, glintSpan: span });
      text.meshes.forEach((m) => engine.overlayScene.add(m));
      let particles: Particles | null = null;
      if (data && data.count > 0) {
        particles = createParticles(data, { emerge: finale });
        particles.meshes.forEach((m) => engine.hdrScene.add(m));
      }
      slots.push({ text, particles, swapCam: cam });
    });
  };

  /** Per frame. Returns true while anything moves (so accumulation restarts). */
  let frameCam: Cam | null = null;
  let viewport: [number, number] = [1, 1];
  let dprNow = 1;
  const taus: number[] = [];
  let handoff = 1; // finale: particles → wordmark
  // particle parameters are written right before each accumulation sample (exact jitter)
  engine.beforeSample = (jitter) => {
    if (!frameCam) return;
    slots.forEach((s, i) => {
      if (s.particles && s.particles.meshes[0].visible) s.particles.update({ viewport, dpr: dprNow, tau: taus[i] ?? 0, jitter, swapCam: s.swapCam, cam: frameCam!, handoff: i === 6 ? handoff : 1 });
    });
  };

  const update = (tl: Timeline, cam: Cam, vp: [number, number]) => {
    frameCam = cam;
    viewport = vp;
    dprNow = Math.min(window.devicePixelRatio || 1, CONFIG.render.maxDpr);
    slots.forEach((s, i) => {
      const finale = i === 6;
      const t = s.text;
      if (!finale) {
        const light = tl.captionLight[i];
        const dissolve = tl.captionDissolve[i];
        t.light.value = light;
        t.blur.value = (1 - light) * 9; // focus pull: blurred → razor sharp
        t.tau.value = dissolve;
        t.glint.value = -1;
        t.meshes.forEach((m) => (m.visible = light > 0.001 && dissolve < 0.999));
        taus[i] = dissolve;
        if (s.particles) {
          const on = dissolve > 0.0005 && dissolve < 0.9995;
          s.particles.meshes.forEach((m) => (m.visible = on));
        }
      } else {
        // the particles land at full brightness and hand over to the wordmark on the same pixels;
        // the focus pull then only sharpens it (no dip to a dim, grey word in between)
        const F = CONFIG.finale;
        const land = smooth(F.assemble[1] - 0.06, F.assemble[1], tl.P - 6);
        handoff = 1 - land;
        t.light.value = land;
        t.blur.value = (1 - tl.wordmarkFocus) * 5;
        t.tau.value = 0;
        t.glint.value = tl.glint > 0 && tl.glint < 1 ? -0.25 + tl.glint * 1.5 : -1;
        t.meshes.forEach((m) => (m.visible = land > 0.001));
        if (s.particles) {
          // τ: 1 = still inside the hole, 0 = assembled into the letters
          const tau = 1 - tl.wordmarkAssemble;
          taus[i] = tau;
          const on = tau < 0.9995 && handoff > 0.001;
          s.particles.meshes.forEach((m) => (m.visible = on));
        }
      }
    });
  };

  return { build, update, clear, holdCentre };
}

export const TEXT_COLOR = TEXT_WHITE;
