import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { AE, TEXT_WHITE } from "./config";
import { ACCUM_FRAG, BLACKHOLE_FRAG, FULLSCREEN_VERT, LENS_FRAG, PARTICLE_FRAG, PARTICLE_VERT, UPSCALE_FRAG } from "./shaders";
import type { Cam, Frame } from "./timeline";
import type { ParticleSamples } from "./textSampler";
import { invertAces } from "./aces";

export type EngineState = {
  frame: Frame;
  cam: Cam;
  swapCams: Cam[]; // per caption (0–5) + wordmark (6)
};

export type Engine = {
  setState: (s: EngineState) => void;
  setParticles: (slot: number, data: ParticleSamples | null) => void;
  setActive: (on: boolean) => void;
  renderStill: (samples?: number) => void;
  info: () => { fps: number; steps: number; scale: number; particles: number };
  destroy: () => void;
};

const HALTON: [number, number][] = Array.from({ length: 16 }, (_, i) => {
  const h = (n: number, b: number) => {
    let f = 1;
    let r = 0;
    while (n > 0) {
      f /= b;
      r += f * (n % b);
      n = Math.floor(n / b);
    }
    return r;
  };
  return [h(i + 1, 2) - 0.5, h(i + 1, 3) - 0.5];
});

function fullscreen(frag: string, uniforms: Record<string, THREE.IUniform>) {
  const m = new THREE.ShaderMaterial({ vertexShader: FULLSCREEN_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  mesh.frustumCulled = false;
  return mesh;
}

export function createEngine(canvas: HTMLCanvasElement, opts: { animate: boolean; quality?: number }): Engine {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
  if (!renderer.capabilities.isWebGL2) throw new Error("WebGL2 required");
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = AE.exposure;
  renderer.setClearColor(0x000000, 1);
  const dummyCam = new THREE.Camera();

  let level = opts.quality ?? AE.startQuality;
  let dpr = Math.min(window.devicePixelRatio || 1, AE.maxDpr);
  let W = 1;
  let H = 1;

  /* ---------- black hole (low-res HDR) ---------- */
  const rtOpts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const rtNew = new THREE.WebGLRenderTarget(1, 1, rtOpts);
  let rtA = new THREE.WebGLRenderTarget(1, 1, rtOpts);
  let rtB = new THREE.WebGLRenderTarget(1, 1, rtOpts);

  const bhU: Record<string, THREE.IUniform> = {
    uRes: { value: new THREE.Vector2(1, 1) },
    uJitter: { value: new THREE.Vector2() },
    uCamPos: { value: new THREE.Vector3() },
    uCamRight: { value: new THREE.Vector3() },
    uCamUp: { value: new THREE.Vector3() },
    uCamFwd: { value: new THREE.Vector3() },
    uTanF: { value: 0.4 },
    uAspect: { value: 1 },
    uShift: { value: new THREE.Vector2() },
    uTime: { value: 20 },
    uSteps: { value: AE.qualityLevels[level].steps },
    uStars: { value: 1 },
    uDisk: { value: 1 },
    uLens: { value: 0 },
    uLensPos: { value: 0 },
    uRing: { value: 1 },
    uHorizon: { value: 0 },
    uCore: { value: 0 },
    uExposure: { value: 1 },
    uPixAng: { value: 0.001 },
    uSpin: { value: AE.spinDir },
  };
  const bhScene = new THREE.Scene();
  bhScene.add(fullscreen(BLACKHOLE_FRAG, bhU));

  const accU: Record<string, THREE.IUniform> = { tNew: { value: rtNew.texture }, tHist: { value: rtA.texture }, uBlend: { value: 1 } };
  const accScene = new THREE.Scene();
  accScene.add(fullscreen(ACCUM_FRAG, accU));

  /* ---------- main HDR scene: upscaled hole + particles ---------- */
  const upU: Record<string, THREE.IUniform> = { tBH: { value: rtB.texture }, uFade: { value: 1 }, uScrim: { value: 0 }, uMobile: { value: 0 } };
  const scene = new THREE.Scene();
  const upQuad = fullscreen(UPSCALE_FRAG, upU);
  upQuad.renderOrder = 0;
  scene.add(upQuad);

  const white = new THREE.Color(TEXT_WHITE).convertLinearToSRGB();
  const restCol = invertAces([white.r, white.g, white.b]);
  const pShared: Record<string, THREE.IUniform> = {
    uCamPos: bhU.uCamPos,
    uCamRight: bhU.uCamRight,
    uCamUp: bhU.uCamUp,
    uCamFwd: bhU.uCamFwd,
    uTanF: bhU.uTanF,
    uAspect: bhU.uAspect,
    uShift: bhU.uShift,
    uSpin: bhU.uSpin,
    uTime: bhU.uTime,
    uViewport: { value: new THREE.Vector2(1, 1) },
  };

  type Slot = { meshes: THREE.Mesh[]; tau: THREE.IUniform; swap: Record<string, THREE.IUniform>; count: number; size: THREE.IUniform };
  const slots: (Slot | null)[] = Array(7).fill(null);
  const quad = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3);
  const quadIdx = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);

  const setParticles = (slot: number, data: ParticleSamples | null) => {
    const old = slots[slot];
    if (old) {
      old.meshes.forEach((m) => {
        scene.remove(m);
        (m.material as THREE.Material).dispose();
      });
      old.meshes[0].geometry.dispose();
      slots[slot] = null;
    }
    if (!data || data.count === 0) return;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", quad);
    g.setIndex(quadIdx);
    g.setAttribute("aRest", new THREE.InstancedBufferAttribute(data.rest, 2));
    g.setAttribute("aCov", new THREE.InstancedBufferAttribute(data.cov, 1));
    g.setAttribute("aCol", new THREE.InstancedBufferAttribute(data.col, 3));
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(data.seed, 3));
    g.setAttribute("aDelay", new THREE.InstancedBufferAttribute(data.delay, 1));
    g.instanceCount = data.count;
    const tau = { value: 0 };
    const size = { value: data.size };
    const swap: Record<string, THREE.IUniform> = {
      sCamPos: { value: new THREE.Vector3() },
      sCamRight: { value: new THREE.Vector3() },
      sCamUp: { value: new THREE.Vector3() },
      sCamFwd: { value: new THREE.Vector3() },
      sTanF: { value: 0.4 },
      sAspect: { value: 1 },
      sShift: { value: new THREE.Vector2() },
    };
    const meshes = [0, 1].map((img) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: PARTICLE_VERT,
        fragmentShader: PARTICLE_FRAG,
        uniforms: { ...pShared, ...swap, uTau: tau, uSize: size, uImage: { value: img }, uEmerge: { value: slot === 6 ? 1 : 0 } },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
      });
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = 1 + img;
      mesh.visible = false;
      if (slot === 6 && img === 1) mesh.userData.skip = true; // no lensed copy for the finale
      scene.add(mesh);
      return mesh;
    });
    slots[slot] = { meshes, tau, swap, count: data.count, size };
  };

  /* ---------- post ---------- */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, dummyCam));
  const restLum = 0.2126 * restCol[0] + 0.7152 * restCol[1] + 0.0722 * restCol[2];
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), AE.bloom.strength, AE.bloom.radius, Math.max(AE.bloom.threshold, restLum * 1.3));
  composer.addPass(bloom);
  const lens = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uCA: { value: 0.02 }, uGrain: { value: 0.035 }, uRes: { value: new THREE.Vector2() } },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: LENS_FRAG,
  });
  composer.addPass(lens);
  composer.addPass(new OutputPass());

  /* ---------- sizing ---------- */
  const resize = () => {
    W = canvas.clientWidth || window.innerWidth;
    H = canvas.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, AE.maxDpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    composer.setPixelRatio(dpr);
    composer.setSize(W, H);
    const q = AE.qualityLevels[level];
    const lw = Math.max(2, Math.floor(W * dpr * q.scale));
    const lh = Math.max(2, Math.floor(H * dpr * q.scale));
    [rtNew, rtA, rtB].forEach((t) => t.setSize(lw, lh));
    bhU.uRes.value.set(lw, lh);
    bhU.uSteps.value = q.steps;
    (pShared.uViewport.value as THREE.Vector2).set(W, H);
    (lens.uniforms.uRes.value as THREE.Vector2).set(W * dpr, H * dpr);
    resetHistory = true;
  };
  let resetHistory = true;
  const ro = new ResizeObserver(() => {
    resize();
    if (!opts.animate) renderStill();
  });

  /* ---------- state ---------- */
  let state: EngineState | null = null;
  let lastP = 0;
  const v3 = (u: THREE.IUniform, a: [number, number, number]) => (u.value as THREE.Vector3).set(a[0], a[1], a[2]);

  const applyState = () => {
    if (!state) return;
    const { frame, cam, swapCams } = state;
    v3(bhU.uCamPos, cam.pos);
    v3(bhU.uCamRight, cam.right);
    v3(bhU.uCamUp, cam.up);
    v3(bhU.uCamFwd, cam.fwd);
    bhU.uTanF.value = cam.tanF;
    bhU.uAspect.value = cam.aspect;
    (bhU.uShift.value as THREE.Vector2).set(cam.shift[0], cam.shift[1]);
    bhU.uStars.value = frame.stars;
    bhU.uDisk.value = frame.disk;
    bhU.uLens.value = frame.lens;
    bhU.uLensPos.value = frame.lensPos;
    bhU.uRing.value = frame.ring;
    bhU.uHorizon.value = frame.horizon;
    bhU.uCore.value = frame.core;
    bhU.uExposure.value = 1;
    upU.uFade.value = frame.exposure;
    upU.uScrim.value = frame.scrim;
    upU.uMobile.value = W < 768 ? 1 : 0;
    const lh = (bhU.uRes.value as THREE.Vector2).y;
    bhU.uPixAng.value = (2 * cam.tanF) / lh;

    slots.forEach((s, i) => {
      if (!s) return;
      const tau = i < 6 ? frame.captionTau[i] : frame.wordmarkTau;
      s.tau.value = tau;
      const vis = opts.animate && tau > 0.0005 && tau < 0.9995;
      s.meshes.forEach((m) => (m.visible = vis && !m.userData.skip));
      const sc = swapCams[i];
      if (sc) {
        v3(s.swap.sCamPos, sc.pos);
        v3(s.swap.sCamRight, sc.right);
        v3(s.swap.sCamUp, sc.up);
        v3(s.swap.sCamFwd, sc.fwd);
        s.swap.sTanF.value = sc.tanF;
        s.swap.sAspect.value = sc.aspect;
        (s.swap.sShift.value as THREE.Vector2).set(sc.shift[0], sc.shift[1]);
      }
    });
  };

  let frameNo = 0;
  const renderFrame = (blend: number) => {
    const j = HALTON[frameNo % HALTON.length];
    (bhU.uJitter.value as THREE.Vector2).set(j[0], j[1]);
    renderer.setRenderTarget(rtNew);
    renderer.render(bhScene, dummyCam);
    accU.tHist.value = rtA.texture;
    accU.uBlend.value = resetHistory ? 1 : blend;
    renderer.setRenderTarget(rtB);
    renderer.render(accScene, dummyCam);
    renderer.setRenderTarget(null);
    upU.tBH.value = rtB.texture;
    lens.uniforms.uTime.value = bhU.uTime.value;
    composer.render();
    [rtA, rtB] = [rtB, rtA];
    resetHistory = false;
    frameNo++;
  };

  function renderStill(samples = 10) {
    applyState();
    resetHistory = true;
    for (let i = 0; i < samples; i++) renderFrame(1 / (i + 1));
  }

  /* ---------- loop with adaptive quality ---------- */
  let active = false;
  let raf = 0;
  let last = performance.now();
  let ema = 16;
  let slowFor = 0;
  let fastFor = 0;
  let warm = 0;
  let fps = 60;
  const setLevel = (l: number) => {
    level = Math.max(0, Math.min(AE.qualityLevels.length - 1, l));
    resize();
  };
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!active || document.hidden || !state) return;
    ema = ema * 0.92 + dt * 1000 * 0.08;
    fps = 1000 / ema;
    warm++;
    if (warm > 40) {
      if (ema > 19.5) slowFor += dt;
      else slowFor = 0;
      if (ema < 11.5) fastFor += dt;
      else fastFor = 0;
      if (slowFor > 0.75 && level < AE.qualityLevels.length - 1) {
        setLevel(level + 1);
        slowFor = 0;
        warm = 0;
      } else if (fastFor > 4 && level > 0) {
        setLevel(level - 1);
        fastFor = 0;
        warm = 0;
      }
    }
    bhU.uTime.value += dt;
    applyState();
    const dP = Math.abs(state.frame.P - lastP);
    lastP = state.frame.P;
    // more history when still (anti-aliasing), less while the camera is moving (no ghosting)
    const blend = Math.min(1, 0.22 + dP * 60);
    renderFrame(blend);
  };

  resize();
  ro.observe(canvas);
  if (opts.animate) raf = requestAnimationFrame(loop);

  return {
    setState: (s) => {
      state = s;
      if (!opts.animate) renderStill();
    },
    setParticles,
    setActive: (on) => {
      active = on;
      if (on) last = performance.now();
    },
    renderStill,
    info: () => ({
      fps,
      steps: AE.qualityLevels[level].steps,
      scale: AE.qualityLevels[level].scale,
      particles: slots.reduce((a, s) => a + (s ? s.count : 0), 0),
    }),
    destroy: () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      slots.forEach((_, i) => setParticles(i, null));
      [rtNew, rtA, rtB].forEach((t) => t.dispose());
      composer.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose?.();
      });
      bhScene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose?.();
      });
      renderer.dispose();
    },
  };
}
