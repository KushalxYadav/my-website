/// <reference types="@webgpu/types" />
// Render engine: WebGPURenderer (WebGPU, or WebGL2 through the same TSL node graph), native DPR,
// progressive temporal supersampling, bloom over the crisp image, AgX/ACES, blue-noise dither.
import * as THREE from "three/webgpu";
import { texture, uniform, vec3, vec4, screenCoordinate, mix, agxToneMapping, acesFilmicToneMapping, sRGBTransferOETF, Fn, select } from "three/tsl";
import { createBloom } from "./bloom";
import { CONFIG } from "./config";
import { LUT, LUT_ROWS, cameraMeta, type GeodesicTables } from "./geodesics";
import { buildStarTables, skyMatrix, CELL_TEX_W, STAR_TEX_W, type StarTables } from "./stars";
import { createBlackHoleNode, makeBlackHoleUniforms, type BHUniforms } from "./blackhole";
import type { Cam } from "./timeline";

export type Backend = "webgpu" | "webgl2";

export type FrameState = {
  cam: Cam;
  scrim?: number;
  scrimRect?: [number, number, number, number];
  stars: number;
  disk: number;
  lens: number;
  lensPos: number;
  ring: number;
  horizon: number;
  core: number;
  fade: number;
};

export type Engine = {
  backend: Backend;
  renderer: THREE.WebGPURenderer;
  uniforms: BHUniforms;
  /** Extra HDR passes drawn after the black hole into the same (jittered) target, e.g. particles. */
  hdrScene: THREE.Scene;
  /** Called before every accumulation sample with that sample's sub-pixel jitter (device px). */
  beforeSample: ((jitter: [number, number]) => void) | null;
  /** Display-space overlay drawn after tone mapping (MSDF text). */
  overlayScene: THREE.Scene;
  overlayCamera: THREE.OrthographicCamera;
  setFrame: (f: FrameState, changed: boolean) => void;
  render: (dt: number) => void;
  renderStill: (samples: number) => Promise<void>;
  /** Render the current frame into an 8-bit target and read it back (screenshots, the fallback still). */
  capture: () => Promise<{ width: number; height: number; data: Uint8Array }>;
  resize: () => void;
  info: () => { backend: Backend; samples: number; ms: number; dpr: number; width: number; height: number; quality: number };
  destroy: () => void;
};

const HALTON = (i: number, b: number) => {
  let f = 1, r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};

const keepAlive: unknown[] = [];

async function loadTables(onProgress: (p: number) => void): Promise<GeodesicTables> {
  try {
    const worker = new Worker(new URL("./geodesics.worker.ts", import.meta.url), { type: "module" });
    return await new Promise<GeodesicTables>((resolve, reject) => {
      worker.onmessage = (e) => {
        if (e.data.p !== undefined) onProgress(e.data.p);
        if (e.data.done) {
          resolve({ uw: e.data.uw, meta: e.data.meta });
          worker.terminate();
        }
      };
      worker.onerror = (e) => reject(e);
      worker.postMessage({});
    });
  } catch {
    const { buildTables } = await import("./geodesics");
    return buildTables(onProgress);
  }
}

export async function createEngine(
  canvas: HTMLCanvasElement,
  opts: { forceWebGL?: boolean; onProgress?: (p: number, label: string) => void; base?: string; offscreen?: boolean },
): Promise<Engine> {
  const base = opts.base ?? "";
  const progress = opts.onProgress ?? (() => {});
  // Request the WebGPU device ourselves and keep the adapter referenced for the page's lifetime
  // (some browsers drop the instance if only the device is held). No WebGPU → WebGL2 fallback.
  let device: GPUDevice | undefined;
  if (!opts.forceWebGL && typeof navigator !== "undefined" && "gpu" in navigator) {
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
      if (adapter) {
        const features = [...adapter.features] as GPUFeatureName[];
        device = await adapter.requestDevice({ requiredFeatures: features });
        keepAlive.push(adapter, device);
      }
    } catch {
      device = undefined;
    }
  }
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, alpha: false, forceWebGL: !device, device, powerPreference: "high-performance" });
  await renderer.init();
  const backend: Backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "webgpu" : "webgl2";
  renderer.setClearColor(0x000000, 1);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // we encode sRGB + dither ourselves
  renderer.autoClear = false;

  /* ---------- assets (preloaded behind the loader) ---------- */
  let done = 0;
  const step = (label: string) => progress(Math.min(0.98, (done += 1) / 6), label);
  const [tables, starBuf, mwTex, bnTex] = await Promise.all([
    loadTables((p) => progress(p * 0.4, "geodesics")).then((t) => (step("geodesics"), t)),
    fetch(`${base}/aether/stars.bin`).then((r) => r.arrayBuffer()).then((b) => (step("stars"), b)),
    new THREE.TextureLoader().loadAsync(`${base}/aether/milkyway.png`).then((t) => (step("milky way"), t)),
    new THREE.TextureLoader().loadAsync(`${base}/aether/bluenoise.png`).then((t) => (step("noise"), t)),
  ]);
  const starTables: StarTables = buildStarTables(starBuf);
  step("sky");

  /* ---------- textures ---------- */
  const lutTex = new THREE.DataTexture(tables.uw, LUT.cols, LUT_ROWS, THREE.RGFormat, THREE.FloatType);
  lutTex.needsUpdate = true;
  const metaData = new Float32Array(LUT_ROWS * 4);
  const metaTex = new THREE.DataTexture(metaData, LUT_ROWS, 1, THREE.RGBAFormat, THREE.FloatType);
  const starTex = new THREE.DataTexture(starTables.stars, STAR_TEX_W, starTables.starTexH, THREE.RGBAFormat, THREE.FloatType);
  starTex.needsUpdate = true;
  const starColTex = new THREE.DataTexture(starTables.colors, STAR_TEX_W, starTables.starTexH, THREE.RGBAFormat, THREE.UnsignedByteType);
  starColTex.needsUpdate = true;
  const cellTex = new THREE.DataTexture(starTables.cells, CELL_TEX_W, starTables.cellTexH, THREE.RGBAFormat, THREE.FloatType);
  cellTex.needsUpdate = true;
  for (const t of [lutTex, metaTex, starTex, starColTex, cellTex]) {
    t.minFilter = THREE.NearestFilter;
    t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
  }
  mwTex.colorSpace = THREE.NoColorSpace;
  mwTex.wrapS = THREE.RepeatWrapping;
  mwTex.minFilter = THREE.LinearMipmapLinearFilter;
  mwTex.anisotropy = 8;
  bnTex.colorSpace = THREE.NoColorSpace;
  bnTex.wrapS = bnTex.wrapT = THREE.RepeatWrapping;
  bnTex.minFilter = bnTex.magFilter = THREE.NearestFilter;
  bnTex.generateMipmaps = false;

  /* ---------- black hole pass ---------- */
  const U = makeBlackHoleUniforms();
  const bhMat = new THREE.NodeMaterial();
  bhMat.fragmentNode = createBlackHoleNode(U, { lut: lutTex, meta: metaTex, stars: starTex, starColors: starColTex, cells: cellTex, milkyWay: mwTex });
  bhMat.depthTest = false;
  bhMat.depthWrite = false;
  const bhQuad = new THREE.QuadMesh(bhMat);

  /* ---------- targets ---------- */
  const rtOpts = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
  // fixed bindings only (no texture-node value swapping): cur → (mix with hist) → out → copy → hist
  const rtCur = new THREE.RenderTarget(1, 1, rtOpts);
  const rtOut = new THREE.RenderTarget(1, 1, rtOpts);
  const rtHist = new THREE.RenderTarget(1, 1, rtOpts);

  // running average: out = mix(hist, cur, 1/n)
  const blendU = uniform(1);
  const accMat = new THREE.NodeMaterial();
  accMat.fragmentNode = vec4(mix(texture(rtHist.texture).rgb, texture(rtCur.texture).rgb, blendU), 1);
  const copyMat = new THREE.NodeMaterial();
  copyMat.fragmentNode = vec4(texture(rtOut.texture).rgb, 1);
  const copyQuad = new THREE.QuadMesh(copyMat);
  const accQuad = new THREE.QuadMesh(accMat);

  // HDR extras (particles) render into rtCur after the black hole, with the same jitter
  const hdrScene = new THREE.Scene();
  const hdrCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  /* ---------- post: bloom over the crisp image → tone map → sRGB → blue-noise dither ---------- */
  const accNode = texture(rtOut.texture);
  const exposureU = uniform(CONFIG.render.exposure);
  const agxU = uniform(CONFIG.render.toneMapping === "agx" ? 1 : 0);
  const ditherU = uniform(CONFIG.render.dither);
  const bloomFx = createBloom(rtOut.texture);
  const bloomStrengthU = uniform(CONFIG.render.bloomStrength);
  const bloomTex = texture(bloomFx.texture);
  const fullOutput = Fn(() => {
    const hdr = accNode.rgb.add(bloomTex.rgb.mul(bloomStrengthU)); // the crisp image is always underneath
    const mapped = select(agxU.greaterThan(0.5), agxToneMapping(hdr, exposureU), acesFilmicToneMapping(hdr, exposureU));
    const srgb = (sRGBTransferOETF(mapped) as unknown as { toVar: () => ReturnType<typeof vec3> }).toVar();
    // blue-noise dither: one LSB, decorrelated per channel → no banding in the black → navy gradients
    const p = screenCoordinate.xy;
    const n = vec3(
      texture(bnTex, p.div(128)).r,
      texture(bnTex, p.add(vec3(37, 71, 0).xy).div(128)).r,
      texture(bnTex, p.add(vec3(91, 19, 0).xy).div(128)).r,
    );
    return vec4(srgb.add(n.sub(0.5).mul(ditherU).div(255)), 1);
  })();
  // the final pass writes display-encoded values itself; the renderer passes them through untouched
  const finalMat = new THREE.NodeMaterial();
  finalMat.fragmentNode = fullOutput;
  const finalQuad = new THREE.QuadMesh(finalMat);

  const overlayScene = new THREE.Scene();
  const overlayCamera = new THREE.OrthographicCamera(0, 1, 0, -1, -1, 1);

  /* ---------- sizing (native DPR, never reduced) ---------- */
  let W = 1, H = 1, dpr = 1;
  const resize = () => {
    W = canvas.clientWidth || window.innerWidth;
    H = canvas.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, CONFIG.render.maxDpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    [rtCur, rtOut, rtHist, rtCapture].forEach((t) => t.setSize(pw, ph));
    bloomFx.setSize(pw, ph);
    U.res.value.set(pw, ph);
    overlayCamera.right = W;
    overlayCamera.bottom = -H;
    overlayCamera.updateProjectionMatrix();
    samples = 0;
  };

  /* ---------- per-frame state ---------- */
  let samples = 0;
  let lastRCam = -1;
  let frameMs = 16;
  const sky = new THREE.Matrix3();
  const setFrame = (f: FrameState, changed: boolean) => {
    const c = f.cam;
    U.camPos.value.set(...c.pos);
    U.camRight.value.set(...c.right);
    U.camUp.value.set(...c.up);
    U.camFwd.value.set(...c.fwd);
    U.tanF.value = c.tanF;
    U.aspect.value = c.aspect;
    U.shift.value.set(c.shift[0], c.shift[1]);
    U.rCam.value = c.dist;
    U.lapseInv.value = 1 / Math.sqrt(1 - 1 / c.dist);
    U.hStars.value = f.stars;
    U.hDisk.value = f.disk;
    U.hLens.value = f.lens;
    U.hLensPos.value = f.lensPos;
    U.hRing.value = f.ring;
    U.hHorizon.value = f.horizon;
    U.hCore.value = f.core;
    U.fade.value = f.fade;
    U.scrim.value = f.scrim ?? 0;
    if (f.scrimRect) U.scrimRect.value.set(...f.scrimRect);
    U.mobile.value = W < 768 ? 1 : 0;
    if (Math.abs(c.dist - lastRCam) > 1e-6) {
      cameraMeta(tables, c.dist, metaData);
      metaTex.needsUpdate = true;
      lastRCam = c.dist;
    }
    if (changed) samples = 0;
  };

  const syncConfig = () => {
    const d = CONFIG.disk;
    U.rin.value = d.inner;
    U.rout.value = d.outer;
    U.thick.value = d.thickness;
    U.spin.value = d.spin;
    U.rotation.value = d.rotation;
    U.flowPeriod.value = d.flowPeriod;
    U.doppler.value = d.dopplerPower;
    U.colorShift.value = d.colorShift;
    U.diskBright.value = d.brightness;
    U.emissivity.value = d.emissivity;
    U.octaves.value = d.octaves;
    U.angFreq.value = d.angularFreq;
    U.radFreq.value = d.radialFreq;
    U.lacA.value = d.lacunarityA;
    U.lacR.value = d.lacunarityR;
    U.sharp.value = d.grooveSharpness;
    U.warp.value = d.warp;
    U.density.value = d.density;
    U.ringBase.value = CONFIG.ring.base;
    U.ringWidth.value = CONFIG.ring.width;
    U.higherBoost.value = CONFIG.ring.higherOrderBoost;
    const s = CONFIG.stars;
    U.starGain.value = s.gain;
    U.refMag.value = s.refMag;
    U.starContrast.value = s.contrast;
    U.starSize.value = (s.sizeArcsec / 3600) * (Math.PI / 180);
    U.twinkle.value = s.twinkle;
    U.milkyWay.value = s.milkyWay;
    sky.fromArray(skyMatrix(s.skyRA, s.skyDec, s.skyRoll));
    U.skyMat.value.copy(sky);
    U.navy.value = CONFIG.render.navyLift;
    exposureU.value = CONFIG.render.exposure;
    agxU.value = CONFIG.render.toneMapping === "agx" ? 1 : 0;
    ditherU.value = CONFIG.render.dither;
    bloomStrengthU.value = CONFIG.render.bloomStrength;
    bloomFx.radius.value = CONFIG.render.bloomRadius;
    bloomFx.threshold.value = CONFIG.render.bloomThreshold;
  };

  const renderSample = (jitter: boolean) => {
    const k = samples;
    const jx = jitter && k > 0 ? HALTON(k, 2) - 0.5 : 0;
    const jy = jitter && k > 0 ? HALTON(k, 3) - 0.5 : 0;
    U.jitter.value.set(jx, jy);
    api.beforeSample?.([jx, jy]);
    renderer.setRenderTarget(rtCur);
    renderer.clear();
    bhQuad.render(renderer);
    if (hdrScene.children.some((c) => c.visible)) renderer.render(hdrScene, hdrCamera);
    // accumulate
    samples = Math.min(samples + 1, 100000);
    blendU.value = 1 / Math.min(samples, CONFIG.render.accumSamples);
    renderer.setRenderTarget(rtOut);
    accQuad.render(renderer);
    renderer.setRenderTarget(rtHist);
    copyQuad.render(renderer);
  };

  const rtCapture = new THREE.RenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: false });
  const present = (target: THREE.RenderTarget | null = opts.offscreen ? rtCapture : null) => {
    if (CONFIG.render.bloomStrength > 0) bloomFx.render(renderer);
    renderer.setRenderTarget(target);
    renderer.clear();
    finalQuad.render(renderer);
    if (overlayScene.children.length) renderer.render(overlayScene, overlayCamera);
    renderer.setRenderTarget(null);
  };

  // Adaptive quality: when frames run long, take work out of each pixel (volume samples, then noise
  // octaves). Resolution is never reduced.
  let level = 0; // 0 = full quality
  let slow = 0, fast = 0;
  const levels = [
    { vol: 3, oct: 0 },
    { vol: 2, oct: 0 },
    { vol: 1, oct: 0 },
    { vol: 1, oct: -1 },
    { vol: 1, oct: -2 },
    { vol: 1, oct: -3 },
  ];
  let lastNow = 0;
  const adapt = () => {
    const now = performance.now();
    const ft = lastNow ? now - lastNow : 16;
    lastNow = now;
    if (ft > 200) return; // tab switch / first frame
    const target = CONFIG.render.targetFrameMs;
    if (ft > target * 1.25) { slow += ft; fast = 0; } else if (ft < target * 0.8) { fast += ft; slow = 0; } else { slow = 0; fast = 0; }
    if (slow > 600 && level < levels.length - 1) { level++; slow = 0; }
    if (fast > 4000 && level > 0) { level--; fast = 0; }
  };

  const render = (dt: number) => {
    const t0 = performance.now();
    syncConfig();
    if (CONFIG.render.adaptive) adapt();
    U.volSamples.value = Math.min(CONFIG.disk.volumeSamples, levels[level].vol);
    U.octaves.value = Math.max(3, CONFIG.disk.octaves + levels[level].oct);
    U.time.value += dt;
    // moving: one centred sample per frame (stable). Idle: keep adding jittered samples.
    const jitter = samples > 0 || CONFIG.render.movingJitter;
    renderSample(jitter);
    present();
    frameMs = frameMs * 0.9 + (performance.now() - t0) * 0.1;
  };

  const renderStill = async (n: number) => {
    syncConfig();
    samples = 0;
    const keep = CONFIG.render.accumSamples;
    CONFIG.render.accumSamples = n;
    for (let i = 0; i < n; i++) {
      renderSample(true);
      if ((i & 7) === 7) await new Promise((r) => setTimeout(r, 0));
    }
    present();
    CONFIG.render.accumSamples = keep;
  };

  resize();
  progress(1, "ready");

  const api: Engine = {
    beforeSample: null,
    backend,
    renderer,
    uniforms: U,
    hdrScene,
    overlayScene,
    overlayCamera,
    setFrame,
    render,
    renderStill,
    capture: async () => {
      present(rtCapture);
      const w = rtCapture.width, h = rtCapture.height;
      const px = (await renderer.readRenderTargetPixelsAsync(rtCapture, 0, 0, w, h)) as Uint8Array;
      return { width: w, height: h, data: px };
    },
    resize,
    info: () => ({ backend, samples, ms: frameMs, dpr, width: W, height: H, quality: level }),
    destroy: () => {
      [rtCur, rtOut, rtHist, rtCapture].forEach((t) => t.dispose());
      bloomFx.dispose();
      [lutTex, metaTex, starTex, starColTex, cellTex, mwTex, bnTex].forEach((t) => t.dispose());
      bhMat.dispose();
      accMat.dispose();
      copyMat.dispose();
      finalMat.dispose();
      renderer.dispose();
    },
  };
  return api;
}
