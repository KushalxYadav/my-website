import * as THREE from "three";
import { SNOISE, STRAND_COLOR, STRAND_FIELD } from "./glsl";

export type StrandsHandle = {
  setOpacity: (o: number) => void;
  setScroll: (s: number) => void;
  setMouse: (x: number, y: number) => void;
  renderOnce: () => void;
  destroy: () => void;
};

type Opts = { strands: number; segments: number; particles: number; glow: number; animate: boolean; dpr: number };

function rand(seed: number) {
  // deterministic so every visitor sees the same composition
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lanes cluster towards the centre of the ribbon (approx. gaussian, clamped). */
function laneSample(r: () => number) {
  const u = r() * 2 - 1;
  const g = Math.sign(u) * Math.pow(Math.abs(u), 0.85); // [-1,1], nearly uniform
  // a quarter of the strands form a wider, fainter outer veil
  return r() < 0.25 ? g * 2.3 : g;
}

export function createStrands(canvas: HTMLCanvasElement, opts: Opts): StrandsHandle {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
    premultipliedAlpha: false,
  });
  renderer.setPixelRatio(opts.dpr);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.Camera(); // unused: shaders write clip space directly

  const uniforms = {
    uTime: { value: 37 },
    uScroll: { value: 0 },
    uAspect: { value: 1 },
    uMouse: { value: new THREE.Vector2(9, 9) },
    uMouseAmt: { value: 0 },
    uOpacity: { value: 1 },
    uPx: { value: 1 },
  };

  const r = rand(1337);

  /* ---------- 1. thin strands (line segments) ---------- */
  {
    const S = opts.strands;
    const N = opts.segments;
    const verts = S * (N + 1);
    const aT = new Float32Array(verts);
    const aLane = new Float32Array(verts);
    const aSeed = new Float32Array(verts);
    const aBright = new Float32Array(verts);
    const index = new Uint32Array(S * N * 2);
    let vi = 0;
    let ii = 0;
    for (let s = 0; s < S; s++) {
      const lane = laneSample(r);
      const seed = r() * 100;
      const bright = Math.pow(r(), 3.2);
      const base = vi;
      for (let k = 0; k <= N; k++) {
        aT[vi] = k / N;
        aLane[vi] = lane;
        aSeed[vi] = seed;
        aBright[vi] = bright;
        vi++;
      }
      for (let k = 0; k < N; k++) {
        index[ii++] = base + k;
        index[ii++] = base + k + 1;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    g.setAttribute("aT", new THREE.BufferAttribute(aT, 1));
    g.setAttribute("aLane", new THREE.BufferAttribute(aLane, 1));
    g.setAttribute("aSeed", new THREE.BufferAttribute(aSeed, 1));
    g.setAttribute("aBright", new THREE.BufferAttribute(aBright, 1));
    g.setIndex(new THREE.BufferAttribute(index, 1));

    const m = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        ${SNOISE}
        ${STRAND_FIELD}
        attribute float aT; attribute float aLane; attribute float aSeed; attribute float aBright;
        varying float vT; varying float vLane; varying float vSeed; varying float vBright; varying float vDepth;
        void main(){
          vec3 p = strandPos(aT, aLane, aSeed);
          vT = aT; vLane = aLane; vSeed = aSeed; vBright = aBright; vDepth = p.z;
          gl_Position = projectP(p);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uOpacity;
        varying float vT; varying float vLane; varying float vSeed; varying float vBright; varying float vDepth;
        ${STRAND_COLOR}
        void main(){
          float edge = smoothstep(0.0, 0.16, vT) * smoothstep(1.0, 0.8, vT);
          float pulse = pow(0.5 + 0.5 * sin(vT * 8.0 - uTime * 0.32 + vSeed * 37.0), 28.0);
          float depthFade = clamp(1.0 - vDepth * 0.6, 0.35, 1.3);
          float a = (0.02 + vBright * 0.17 + pulse * (0.1 + vBright * 0.45)) * edge * depthFade;
          a *= abs(vLane) > 1.0 ? 0.55 : 1.0 - 0.3 * abs(vLane);
          gl_FragColor = vec4(strandColor(vT, vLane) * (1.0 + pulse * 0.6), a * uOpacity);
        }`,
    });
    const lines = new THREE.LineSegments(g, m);
    lines.frustumCulled = false;
    scene.add(lines);
  }

  /* ---------- 2. soft glow ribbons (fake bloom) ---------- */
  {
    const G = opts.glow;
    const N = 96;
    const verts = G * (N + 1) * 2;
    const aT = new Float32Array(verts);
    const aSide = new Float32Array(verts);
    const aLane = new Float32Array(verts);
    const aSeed = new Float32Array(verts);
    const aW = new Float32Array(verts);
    const aA = new Float32Array(verts);
    const idx: number[] = [];
    let vi = 0;
    for (let s = 0; s < G; s++) {
      // first two are broad core glows, the rest narrow halos around bright strands
      const broad = s < 2;
      const lane = broad ? (s === 0 ? 0 : 0.35) : laneSample(r);
      const seed = r() * 100;
      const w = broad ? (s === 0 ? 0.22 : 0.14) : 0.008 + r() * 0.014;
      const alpha = broad ? (s === 0 ? 0.05 : 0.035) : 0.025 + r() * 0.04;
      const base = vi;
      for (let k = 0; k <= N; k++) {
        for (const side of [-1, 1]) {
          aT[vi] = k / N;
          aSide[vi] = side;
          aLane[vi] = lane;
          aSeed[vi] = seed;
          aW[vi] = w;
          aA[vi] = alpha;
          vi++;
        }
      }
      for (let k = 0; k < N; k++) {
        const a = base + k * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    g.setAttribute("aT", new THREE.BufferAttribute(aT, 1));
    g.setAttribute("aSide", new THREE.BufferAttribute(aSide, 1));
    g.setAttribute("aLane", new THREE.BufferAttribute(aLane, 1));
    g.setAttribute("aSeed", new THREE.BufferAttribute(aSeed, 1));
    g.setAttribute("aW", new THREE.BufferAttribute(aW, 1));
    g.setAttribute("aA", new THREE.BufferAttribute(aA, 1));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        ${SNOISE}
        ${STRAND_FIELD}
        attribute float aT; attribute float aSide; attribute float aLane; attribute float aSeed; attribute float aW; attribute float aA;
        varying float vT; varying float vSide; varying float vLane; varying float vA;
        void main(){
          // broad glows follow the ribbon centre; the noise-free version keeps them calm
          vec3 p0 = strandPos(aT, aLane, aSeed);
          vec3 p1 = strandPos(min(aT + 0.004, 1.0), aLane, aSeed);
          vec4 c0 = projectP(p0);
          vec4 c1 = projectP(p1);
          vec2 s0 = c0.xy / c0.w; vec2 s1 = c1.xy / c1.w;
          vec2 dir = normalize(vec2((s1.x - s0.x) * uAspect, s1.y - s0.y) + 1e-6);
          vec2 nrm = vec2(-dir.y, dir.x);
          float breathe = 0.85 + 0.15 * sin(uTime * 0.2 + aSeed);
          s0 += vec2(nrm.x / uAspect, nrm.y) * aW * aSide * breathe;
          gl_Position = vec4(s0 * c0.w, 0.0, c0.w);
          vT = aT; vSide = aSide; vLane = aLane; vA = aA;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying float vT; varying float vSide; varying float vLane; varying float vA;
        const vec3 C_BLUE   = vec3(0.231, 0.510, 0.965);
        const vec3 C_CYAN   = vec3(0.133, 0.827, 0.933);
        const vec3 C_INDIGO = vec3(0.388, 0.400, 0.945);
        void main(){
          float g = exp(-vSide * vSide * 3.2);
          float edge = smoothstep(0.0, 0.2, vT) * smoothstep(1.0, 0.75, vT);
          vec3 col = mix(C_BLUE, C_CYAN, smoothstep(0.25, 0.9, vT));
          col = mix(col, C_INDIGO, smoothstep(0.3, 1.0, abs(vLane)) * 0.6);
          gl_FragColor = vec4(col, g * edge * vA * uOpacity);
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  /* ---------- 3. floating particles ---------- */
  {
    const P = opts.particles;
    const aSeed = new Float32Array(P * 4);
    for (let i = 0; i < P; i++) {
      aSeed[i * 4] = r();
      aSeed[i * 4 + 1] = laneSample(r) * 1.35;
      aSeed[i * 4 + 2] = r();
      aSeed[i * 4 + 3] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P * 3), 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(aSeed, 4));
    const m = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        ${SNOISE}
        ${STRAND_FIELD}
        uniform float uPx;
        attribute vec4 aSeed;
        varying float vA; varying float vT;
        void main(){
          float t = fract(aSeed.x + uTime * (0.002 + aSeed.z * 0.004));
          vec3 p = strandPos(t, aSeed.y, aSeed.w * 50.0);
          p += vec3(sin(uTime * 0.3 + aSeed.w * 30.0), cos(uTime * 0.25 + aSeed.z * 20.0), 0.0) * 0.02;
          vec4 c = projectP(p);
          gl_Position = c;
          float tw = 0.55 + 0.45 * sin(uTime * (0.6 + aSeed.z) + aSeed.w * 60.0);
          vA = tw * smoothstep(0.0, 0.1, t) * smoothstep(1.0, 0.85, t) * (0.35 + 0.65 * aSeed.z);
          vT = t;
          gl_PointSize = (1.2 + aSeed.w * 2.8) * uPx / c.w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying float vA; varying float vT;
        void main(){
          vec2 d = gl_PointCoord - 0.5;
          float g = exp(-dot(d, d) * 18.0);
          vec3 col = mix(vec3(0.55, 0.78, 1.0), vec3(0.6, 0.95, 1.0), vT);
          gl_FragColor = vec4(col, g * vA * uOpacity * 0.9);
        }`,
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    scene.add(pts);
  }

  /* ---------- loop ---------- */
  let w = 0;
  let h = 0;
  const resize = () => {
    w = canvas.clientWidth || window.innerWidth;
    h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    uniforms.uAspect.value = w / h;
    uniforms.uPx.value = opts.dpr;
  };
  resize();
  const ro = new ResizeObserver(() => {
    resize();
    if (!opts.animate) renderer.render(scene, camera);
  });
  ro.observe(canvas);

  const target = { scroll: 0, mx: 9, my: 9, mAmt: 0 };
  let raf = 0;
  let last = performance.now();

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (uniforms.uOpacity.value < 0.004 || document.hidden) return;
    // ease towards targets: everything settles, nothing snaps
    const k = 1 - Math.exp(-dt * 2.2);
    uniforms.uScroll.value += (target.scroll - uniforms.uScroll.value) * k;
    const km = 1 - Math.exp(-dt * 3.5);
    uniforms.uMouse.value.x += (target.mx - uniforms.uMouse.value.x) * km;
    uniforms.uMouse.value.y += (target.my - uniforms.uMouse.value.y) * km;
    uniforms.uMouseAmt.value += (target.mAmt - uniforms.uMouseAmt.value) * km;
    uniforms.uTime.value += dt;
    renderer.render(scene, camera);
  };

  if (opts.animate) raf = requestAnimationFrame(frame);
  else renderer.render(scene, camera);

  return {
    setOpacity: (o) => {
      const changed = Math.abs(o - uniforms.uOpacity.value) > 0.001;
      uniforms.uOpacity.value = o;
      if (!opts.animate && changed) renderer.render(scene, camera);
    },
    setScroll: (s) => {
      target.scroll = s;
      if (!opts.animate) {
        uniforms.uScroll.value = s;
      }
    },
    setMouse: (x, y) => {
      target.mx = x;
      target.my = y;
      target.mAmt = 1;
    },
    renderOnce: () => renderer.render(scene, camera),
    destroy: () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose?.();
      });
      renderer.dispose();
    },
  };
}
