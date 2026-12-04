import * as THREE from "three";

export type BHUniforms = {
  R: number; // core (shadow) radius, in units of min(viewport)
  cx: number; // centre, 0..1 of width
  cy: number; // centre, 0..1 of height (from bottom)
  stars: number;
  disk: number;
  lens: number; // strength of the passing blur
  lensPos: number; // -1..1 position of the blur band across the disk
  ring: number;
  horizon: number;
  core: number;
  base: number; // overall exposure (fade-in)
  fade: number; // 1 = black
};

export type BlackHoleHandle = {
  set: (u: Partial<BHUniforms>) => void;
  setActive: (on: boolean) => void;
  destroy: () => void;
};

const FRAG = /* glsl */ `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uR;
uniform vec2 uC;
uniform float uStars, uDisk, uLens, uLensPos, uRing, uHorizon, uCore, uBase, uFade, uQuality;
varying vec2 vUv;

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), f.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), f.x), f.y); }

// ice white → ice → lavender → violet → deep violet, by brightness
vec3 ramp(float b){
  vec3 c0 = vec3(0.204, 0.125, 0.459); // #342075
  vec3 c1 = vec3(0.365, 0.267, 0.765); // #5D44C3
  vec3 c2 = vec3(0.592, 0.604, 0.918); // #979AEA
  vec3 c3 = vec3(0.671, 0.863, 0.965); // #ABDCF6
  vec3 c4 = vec3(0.906, 0.953, 0.984); // #E7F3FB
  b = clamp(b, 0.0, 1.0);
  if (b < 0.25) return mix(c0, c1, b / 0.25);
  if (b < 0.5)  return mix(c1, c2, (b - 0.25) / 0.25);
  if (b < 0.75) return mix(c2, c3, (b - 0.5) / 0.25);
  return mix(c3, c4, (b - 0.75) / 0.25);
}

// a hairline: 1 on integer values of q, about 1 device pixel wide (soft = wider)
float hair(float q, float soft){
  float f = fract(q);
  float d = min(f, 1.0 - f);
  float w = fwidth(q) * soft + 1e-5;
  return 1.0 - smoothstep(0.0, w, d);
}

// Fine streaks of the disk at disk radius rd (in R units) and azimuth phi
float streaks(float rd, float phi, float soft){
  float omega = 0.22 / pow(max(rd, 0.5), 1.5);
  float a = phi + uTime * omega;
  float acc = 0.0;
  // layer A: dense hairlines broken into arcs
  float wob = (vnoise(vec2(a * 2.0, rd * 3.0)) - 0.5) * 0.06;
  float qA = (rd + wob) * 34.0;
  float idA = floor(qA + 0.5);
  float hA = hash11(idA * 1.37);
  float segA = smoothstep(0.15, 0.9, 0.5 + 0.5 * sin(a * (1.0 + floor(hA * 4.0)) + hA * 31.0));
  acc += hair(qA, soft) * (0.25 + 0.75 * hA) * mix(0.15, 1.0, segA);
  if (uQuality > 0.5) {
    // layer B: finer, offset, different breakup
    float qB = (rd - wob * 0.6) * 57.0 + 0.37;
    float idB = floor(qB + 0.5);
    float hB = hash11(idB * 2.71 + 7.0);
    float segB = smoothstep(0.3, 1.0, 0.5 + 0.5 * sin(a * (2.0 + floor(hB * 5.0)) - hB * 17.0));
    acc += hair(qB, soft) * (0.15 + 0.6 * hB) * segB * 0.8;
  }
  return acc;
}

float diskProfile(float rd){
  float rin = 1.45, rout = 2.6;
  float inner = smoothstep(rin, rin + 0.12, rd);
  float outer = 1.0 - smoothstep(rout - 0.55, rout, rd);
  return inner * outer * pow(rin / max(rd, rin), 1.6);
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  float m = min(uRes.x, uRes.y);
  vec2 p = (frag - uC * uRes) / m;
  // a slight roll of the whole system
  float ca = cos(-0.12), sa = sin(-0.12);
  p = mat2(ca, -sa, sa, ca) * p;
  float R = uR;
  vec2 q = p / R;              // in units of the core radius
  float r = length(q);
  float px = 1.0 / (m * R);    // one pixel in R units

  vec3 col = vec3(0.0);

  // navy lift near the light
  col += vec3(0.0196, 0.0235, 0.047) * exp(-max(r - 1.0, 0.0) / 2.4) * uBase;

  // ---- stars, lensed around the hole ----
  {
    vec2 sq = q;
    float rr = max(r, 0.001);
    sq = q + normalize(q) * (1.6 / rr);       // light bends around the mass
    vec2 sp = sq * R * m / 30.0;              // ~30px cells
    vec2 cell = floor(sp);
    float h = hash12(cell);
    if (h > 0.86) {
      vec2 o = vec2(hash12(cell + 3.1), hash12(cell + 7.7));
      float d = length(fract(sp) - o) * 30.0;  // in px
      float tw = 0.75 + 0.25 * sin(uTime * (0.4 + h) + h * 50.0);
      float s = exp(-d * d * 0.9) * pow(hash12(cell + 1.3), 3.0) * tw;
      col += vec3(0.78, 0.8, 0.95) * s * uStars * smoothstep(1.05, 1.4, r);
    }
  }

  // ---- disk ----
  float k = 0.2;  // apparent thickness: cos(inclination)
  float soft = 1.0;
  // lensing step: a blur band passing over the disk
  float band = exp(-pow((q.x - uLensPos * 3.0) / 0.9, 2.0)) * uLens;
  soft += band * 9.0;

  vec2 dq = vec2(q.x, q.y / k);
  float rd = length(dq);
  float phi = atan(dq.y, dq.x);
  float dop = 1.0 + 0.55 * cos(phi + 3.14159);   // approaching side brighter
  float prof = diskProfile(rd);
  float s = streaks(rd, phi, soft) * mix(1.0, 0.75, band);
  float bright = (s * 0.9 + 0.05) * prof * dop;
  float front = step(dq.y, 0.0);        // near half: in front of the core
  float directBack = bright * (1.0 - front);
  float directFront = bright * front;

  // lensed image of the far side, bent up over the top
  float lensed = 0.0;
  {
    float ang = atan(q.y, q.x);
    float up = smoothstep(-0.25, 0.55, q.y / max(r, 1e-3));
    float rl = 1.45 + (r - 1.16) * 1.75;     // map screen radius → disk radius
    float pl = diskProfile(rl) * smoothstep(1.12, 1.2, r);
    float sl = streaks(rl, ang + 1.7, soft * 1.2);
    lensed += (sl * 0.85 + 0.05) * pl * up * (1.0 + 0.45 * cos(ang + 3.14159));
    // thin secondary image under the core
    float down = smoothstep(0.2, -0.6, q.y / max(r, 1e-3));
    float r2 = 1.45 + (r - 1.12) * 5.5;
    lensed += streaks(r2, ang - 0.6, soft) * diskProfile(r2) * down * 0.35 * smoothstep(1.1, 1.14, r);
  }

  // behind the hole: far half of the disk + lensed light
  float backI = (directBack + lensed * 0.8) * uDisk;
  col += ramp(backI * 1.55) * min(backI * 2.2, 1.6);

  // ---- photon ring: a hairline at 1.08 R ----
  float ringD = abs(r - 1.08) / px;
  float ring = exp(-ringD * ringD * 0.6) * (0.55 + 0.45 * smoothstep(-1.0, 1.0, q.y));
  ring += exp(-pow(abs(r - 1.035) / px, 2.0) * 1.2) * 0.25;
  col += vec3(0.906, 0.953, 0.984) * ring * uRing;

  // ---- the shadow swallows everything behind it ----
  float shadow = smoothstep(1.0 - px * 1.5, 1.0, r);
  col *= shadow;

  // ---- event horizon: a lavender hairline at the edge of the shadow ----
  float hz = exp(-pow(abs(r - 1.0) / (px * 1.4), 2.0));
  col += vec3(0.592, 0.604, 0.918) * hz * uHorizon * 0.9;
  col += vec3(0.365, 0.267, 0.765) * smoothstep(0.7, 1.0, r) * (1.0 - shadow) * uHorizon * 0.06;

  // ---- near half of the disk, in front of everything ----
  float frontI = directFront * uDisk;
  col += ramp(frontI * 1.55) * min(frontI * 2.2, 1.6);

  // ---- singularity: a pinprick of light at the core ----
  float cd = r / px;
  col += vec3(0.906, 0.953, 0.984) * exp(-cd * cd * 0.35) * uCore;
  col += vec3(0.59, 0.6, 0.92) * exp(-r * r * 160.0) * uCore * 0.08;

  col *= uBase * (1.0 - uFade);
  // tiny dither against banding
  col += (hash12(frag + fract(uTime)) - 0.5) / 255.0;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

export function createBlackHole(
  canvas: HTMLCanvasElement,
  opts: { dpr: number; quality: number; animate: boolean },
): BlackHoleHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(opts.dpr);
  renderer.setClearColor(0x000000, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();

  const uniforms = {
    uRes: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 12 },
    uR: { value: 0.1 },
    uC: { value: new THREE.Vector2(0.6, 0.5) },
    uStars: { value: 0 },
    uDisk: { value: 0 },
    uLens: { value: 0 },
    uLensPos: { value: -1 },
    uRing: { value: 0 },
    uHorizon: { value: 0 },
    uCore: { value: 0 },
    uBase: { value: 0 },
    uFade: { value: 0 },
    uQuality: { value: opts.quality },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: FRAG,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  scene.add(quad);

  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    uniforms.uRes.value.set(w * opts.dpr, h * opts.dpr);
    dirty = true;
  };
  let dirty = true;
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  // targets are eased: slow, deliberate, settles without overshoot
  const target: BHUniforms = {
    R: 0.1, cx: 0.6, cy: 0.5, stars: 0, disk: 0, lens: 0, lensPos: -1, ring: 0, horizon: 0, core: 0, base: 0, fade: 0,
  };
  const map: Record<keyof BHUniforms, { value: number } | null> = {
    R: uniforms.uR, cx: null, cy: null, stars: uniforms.uStars, disk: uniforms.uDisk, lens: uniforms.uLens,
    lensPos: uniforms.uLensPos, ring: uniforms.uRing, horizon: uniforms.uHorizon, core: uniforms.uCore,
    base: uniforms.uBase, fade: uniforms.uFade,
  };
  let first = true;

  let active = false;
  let raf = 0;
  let last = performance.now();
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!active || document.hidden) return;
    const kk = first ? 1 : 1 - Math.exp(-dt * 3.2);
    first = false;
    let moving = false;
    for (const key of Object.keys(target) as (keyof BHUniforms)[]) {
      const tv = target[key];
      if (key === "cx" || key === "cy") {
        const cur = key === "cx" ? uniforms.uC.value.x : uniforms.uC.value.y;
        const nv = cur + (tv - cur) * kk;
        if (Math.abs(nv - cur) > 1e-5) moving = true;
        if (key === "cx") uniforms.uC.value.x = nv;
        else uniforms.uC.value.y = nv;
        continue;
      }
      const u = map[key]!;
      const nv = u.value + (tv - u.value) * kk;
      if (Math.abs(nv - u.value) > 1e-5) moving = true;
      u.value = nv;
    }
    if (opts.animate) uniforms.uTime.value += dt;
    if (opts.animate || moving || dirty) {
      renderer.render(scene, camera);
      dirty = false;
    }
  };
  raf = requestAnimationFrame(frame);

  return {
    set: (u) => Object.assign(target, u),
    setActive: (on) => {
      active = on;
      dirty = true;
    },
    destroy: () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      quad.geometry.dispose();
      mat.dispose();
      renderer.dispose();
    },
  };
}
