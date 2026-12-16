// @ts-nocheck — TSL node graph (see blackhole.ts)
// GPU particles for the captions. Positions are a closed-form function of the dissolve progress τ,
// evaluated on the GPU every frame: there is no simulation state, so scrolling back up runs the
// exact same paths backwards and the text reassembles pixel for pixel.
//
// Per-frame parameters reach the vertex shader as uniforms that re-read a separately held value on every
// draw (the same mechanism three uses for its camera matrices): a plain vertex-stage uniform changed after
// its first upload did not reach the shader in testing.
import * as THREE from "three/webgpu";
import {
  attribute, positionGeometry, float, vec2, vec3, vec4, select, clamp, smoothstep, mix, normalize, length,
  dot, sin, cos, atan, pow, sqrt, exp, abs, max, min, inverseSqrt, asin, log2, varying, uniform,
} from "three/tsl";
import { B_CRIT, CONFIG, PALETTE } from "./config";
import type { Cam } from "./timeline";
import type { ParticleData } from "./text";

const lin = (hex: string) => {
  const c = new THREE.Color(hex);
  return vec3(c.r, c.g, c.b);
};

// per-frame parameters (held on the CPU, read by the shader through per-draw uniform callbacks)
type Held = {
  viewport: THREE.Vector2; dpr: { v: number }; spacing: { v: number }; tau: { v: number };
  turns: THREE.Vector2; streak: { v: number }; radius: { v: number }; brightness: { v: number }; jitter: THREE.Vector2;
  sCamPos: THREE.Vector3; sCamRight: THREE.Vector3; sCamUp: THREE.Vector3; sCamFwd: THREE.Vector3; sLens: THREE.Vector2; sShift: THREE.Vector2;
  camPos: THREE.Vector3; camRight: THREE.Vector3; camUp: THREE.Vector3; camFwd: THREE.Vector3; lens: THREE.Vector2; shift: THREE.Vector2;
  disk: THREE.Vector2; // outer radius, spin
};

export function createParticles(data: ParticleData, opts: { emerge: boolean }) {
  const quad = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(quad, 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute("aRest", new THREE.InstancedBufferAttribute(data.rest, 2));
  geo.setAttribute("aCov", new THREE.InstancedBufferAttribute(data.cov, 1));
  geo.setAttribute("aCol", new THREE.InstancedBufferAttribute(data.col, 3));
  geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(data.seed, 3));
  geo.setAttribute("aDelay", new THREE.InstancedBufferAttribute(data.delay, 1));
  geo.instanceCount = data.count;

  const V2 = () => new THREE.Vector2(), V3 = () => new THREE.Vector3(), N = () => ({ v: 0 });
  const held: Held = {
    viewport: V2(), dpr: N(), spacing: N(), tau: N(), turns: V2(), streak: N(), radius: N(), brightness: N(), handoff: N(), jitter: V2(),
    sCamPos: V3(), sCamRight: V3(), sCamUp: V3(), sCamFwd: V3(), sLens: V2(), sShift: V2(),
    camPos: V3(), camRight: V3(), camUp: V3(), camFwd: V3(), lens: V2(), shift: V2(), disk: V2(),
  };

  const PAL = PALETTE.map(lin);
  const palette = (x) => {
    const t = clamp(x, 0, 1).mul(4);
    return mix(mix(mix(PAL[0], PAL[1], clamp(t, 0, 1)), PAL[2], clamp(t.sub(1), 0, 1)), mix(PAL[3], PAL[4], clamp(t.sub(3), 0, 1)), clamp(t.sub(2), 0, 1));
  };

  const makeMaterial = (image: 0 | 1) => {
    // a uniform that re-reads its held value on every draw
    const U = (get: () => unknown, init: unknown) => {
      const u = uniform(init);
      u.onObjectUpdate(get);
      return u;
    };
    const viewport = U(() => held.viewport, new THREE.Vector2());
    const dpr = U(() => held.dpr.v, 1);
    const spacing = U(() => held.spacing.v, 1);
    const tau = U(() => held.tau.v, 0);
    const turnsV = U(() => held.turns, new THREE.Vector2());
    const turnsMin = turnsV.x, turnsMax = turnsV.y;
    const streak = U(() => held.streak.v, 1);
    const radius = U(() => held.radius.v, 1);
    const brightness = U(() => held.brightness.v, 1);
    const handoff = U(() => held.handoff.v, 1); // 1 → 0 while the finished wordmark takes over the same pixels
    const jitter = U(() => held.jitter, new THREE.Vector2());
    const sCamPos = U(() => held.sCamPos, new THREE.Vector3());
    const sCamRight = U(() => held.sCamRight, new THREE.Vector3());
    const sCamUp = U(() => held.sCamUp, new THREE.Vector3());
    const sCamFwd = U(() => held.sCamFwd, new THREE.Vector3());
    const sLens = U(() => held.sLens, new THREE.Vector2());
    const sTanF = sLens.x, sAspect = sLens.y;
    const sShift = U(() => held.sShift, new THREE.Vector2());
    const camPos = U(() => held.camPos, new THREE.Vector3());
    const camRight = U(() => held.camRight, new THREE.Vector3());
    const camUp = U(() => held.camUp, new THREE.Vector3());
    const camFwd = U(() => held.camFwd, new THREE.Vector3());
    const lensU = U(() => held.lens, new THREE.Vector2());
    const tanF = lensU.x, aspect = lensU.y;
    const shift = U(() => held.shift, new THREE.Vector2());
    const diskU = U(() => held.disk, new THREE.Vector2());
    const rout = diskU.x, spin = diskU.y;

    const rest = attribute("aRest", "vec2");
    const seed = attribute("aSeed", "vec3");
    const cov = attribute("aCov", "float");
    const restCol = attribute("aCol", "vec3");
    const delay = attribute("aDelay", "float");

    // world point on the plane through the hole, under the text pixel, seen from the hand-off camera
    const ndc0 = vec2(rest.x.div(viewport.x).mul(2).sub(1), float(1).sub(rest.y.div(viewport.y).mul(2))).sub(sShift);
    const d0 = normalize(sCamFwd.add(sCamRight.mul(ndc0.x.mul(sAspect).mul(sTanF))).add(sCamUp.mul(ndc0.y.mul(sTanF))));
    const W0 = sCamPos.add(d0.mul(dot(sCamPos.negate(), sCamFwd).div(dot(d0, sCamFwd))));

    // divergence-free "ABC" flow: dust torn off like curl noise
    const abc = (p) =>
      vec3(
        sin(p.y.mul(1.3).add(seed.x.mul(6))).add(cos(p.z.mul(0.9).add(seed.y.mul(5)))),
        sin(p.z.mul(1.1).add(seed.y.mul(7))).add(cos(p.x.mul(1.2).add(seed.z.mul(4)))),
        sin(p.x.mul(0.8).add(seed.z.mul(6.5))).add(cos(p.y.mul(1.4).add(seed.x.mul(3)))),
      );

    // the fall: tear off → join the disk orbit → spiral in (Keplerian: faster inside) → horizon
    const path = (t) => {
      const tear = smoothstep(0, 0.3, t);
      const drift = abc(W0.mul(0.32).add(seed.mul(3))).mul(0.55).mul(tear).mul(float(1).sub(smoothstep(0.28, 0.7, t))).add(normalize(W0.negate()).mul(tear).mul(1.2));
      const r0 = clamp(length(W0.xz).mul(0.85), rout.mul(0.8), rout.mul(1.3));
      const phi0 = atan(W0.z, W0.x).add(seed.x.sub(0.5).mul(0.35));
      const o = smoothstep(0.1, 1, t);
      const r = mix(r0, 0.98, pow(o, 1.45));
      const turns = mix(turnsMin, turnsMax, seed.y);
      const K = turns.mul(6.2832).div(float(1).sub(inverseSqrt(r0)));
      const phi = phi0.add(spin.mul(K).mul(inverseSqrt(r).sub(inverseSqrt(r0))));
      const orbit = vec3(r.mul(cos(phi)), seed.z.sub(0.5).mul(0.25).mul(float(1).sub(o)), r.mul(sin(phi)));
      const j = smoothstep(0.06, 0.55, t);
      const W = mix(W0.add(drift), orbit, j.mul(j).mul(float(3).sub(j.mul(2))));
      const tangent = normalize(vec3(sin(phi).negate(), 0, cos(phi))).mul(spin);
      return { W, r, tangent };
    };

    // point-lens images of a world point (primary, or the secondary under the hole); hidden by the shadow
    const imageOf = (W) => {
      const d = W.sub(camPos);
      const dist = length(d);
      const L = camPos.negate();
      const Dl = length(L);
      const Lh = L.div(Dl);
      const z = dot(d, Lh);
      const perp = d.sub(Lh.mul(z));
      const pl = max(length(perp), 1e-5);
      const e = perp.div(pl);
      const beta = atan(pl, max(z, 1e-4));
      const behind = smoothstep(Dl.sub(0.2), Dl.add(1.2), z);
      const Dls = max(z.sub(Dl), 0);
      const tE2 = float(2).mul(Dls).div(Dl.mul(max(z, 1e-3)));
      const root = sqrt(beta.mul(beta).add(tE2.mul(4)));
      const tp = beta.add(root).mul(0.5);
      const tm = beta.sub(root).mul(0.5);
      const theta = image === 0 ? mix(beta, tp, behind) : tm;
      let weight = image === 0 ? float(1) : behind.mul(clamp(pow(abs(tm).div(max(tp, 1e-4)), 2), 0, 1));
      const shadowA = asin(clamp(float(B_CRIT).div(Dl), 0, 1));
      weight = weight.mul(float(1).sub(behind.mul(float(1).sub(smoothstep(shadowA.mul(0.98), shadowA.mul(1.04), abs(theta))))));
      const lensed = Lh.mul(cos(theta)).add(e.mul(sin(theta)));
      const di = image === 0 ? select(z.lessThan(0), d.div(dist), lensed) : lensed;
      const q = di.mul(dist);
      const zc = max(dot(q, camFwd), 1e-3);
      const ndc = vec2(dot(q, camRight).div(zc.mul(tanF).mul(aspect)), dot(q, camUp).div(zc.mul(tanF))).add(shift);
      return { px: vec2(ndc.x.add(1).mul(0.5).mul(viewport.x), float(1).sub(ndc.y).mul(0.5).mul(viewport.y)), weight };
    };

    // screen-space spiral out of the centre (finale wordmark); t: 0 = letter, 1 = centre
    const emergePx = (t) => {
      const C = viewport.mul(0.5);
      const dT = rest.sub(C);
      const rho = length(dT);
      const th = atan(dT.y, dT.x);
      // inner dust turns faster than outer (a sheared spiral, never a rigidly rotating word); the angle settles
      // before the radius does, so every letter arrives upright and the last stretch is a calm radial glide
      const shear = float(1.35).sub(clamp(rho.div(viewport.x.mul(0.35)), 0, 1).mul(0.7));
      const turns = mix(turnsMin, turnsMax, seed.y).mul(0.5).mul(shear).mul(seed.x.mul(0.5).add(0.75));
      const a = th.add(spin.mul(turns).mul(6.2832).mul(pow(t, 1.9)));
      const k = pow(t, 0.85);
      const wob = vec2(sin(seed.x.mul(40).add(t.mul(9))), cos(seed.z.mul(37).add(t.mul(7)))).mul(3).mul(sin(t.mul(3.1416)));
      return C.add(vec2(cos(a), sin(a)).mul(rho.mul(float(1).sub(k)))).add(wob);
    };

    const m = new THREE.NodeMaterial();
    m.transparent = true;
    m.depthTest = false;
    m.depthWrite = false;
    m.blending = THREE.AdditiveBlending;
    m.premultipliedAlpha = true;
    m.side = THREE.DoubleSide; // the px → clip y-flip reverses the quad winding

    const t = clamp(tau.mul(1.75).sub(delay), 0, 1);
    const tPrev = clamp(t.sub(0.02), 0, 1);
    let px, pxp, r, tangent, weight, Wnow;
    if (opts.emerge) {
      px = emergePx(t);
      pxp = emergePx(tPrev);
      r = float(1).add(float(8).mul(float(1).sub(pow(t, 1.35))));
      tangent = vec3(1, 0, 0);
      weight = float(1);
      Wnow = vec3(0, 0, 0);
    } else {
      const a = path(t);
      const b = path(tPrev);
      const ia = imageOf(a.W);
      const ib = imageOf(b.W);
      px = ia.px;
      pxp = ib.px;
      r = a.r;
      tangent = a.tangent;
      weight = ia.weight;
      Wnow = a.W;
    }
    // device-pixel geometry: sub-pixel discs at rest, energy-conserving streaks in flight
    const vel = px.sub(pxp).mul(dpr);
    const speed = length(vel);
    const along = select(speed.greaterThan(1e-4), vel.div(max(speed, 1e-4)), vec2(1, 0));
    const across = vec2(along.y.negate(), along.x);
    const moving = smoothstep(0, 0.06, t);
    const shrink = mix(float(1), float(0.55), smoothstep(0.3, 1, t)).mul(smoothstep(0.85, 2.2, r));
    const size = max(spacing.mul(dpr).mul(radius).mul(2).mul(max(shrink, 0.3)), 1.0);
    const len = mix(size, clamp(speed.mul(1.6), size, streak), moving);
    const corner = positionGeometry.xy;
    const offs = along.mul(corner.x).mul(len.mul(0.5).add(1)).add(across.mul(corner.y).mul(size.mul(0.5).add(1)));
    // to clip space: ndc = css px · (2 / viewport) − 1
    const devPx = px.add(offs.add(jitter).div(dpr));
    const inv = vec2(2, 2).div(viewport);
    m.vertexNode = vec4(devPx.x.mul(inv.x).sub(1), float(1).sub(devPx.y.mul(inv.y)), 0, 1);

    // colour: the text colour → neutral ice in flight → disk palette with Doppler beaming; dims at the horizon
    const toCam = normalize(camPos.sub(Wnow));
    const beta = min(sqrt(float(0.5).div(max(r.sub(1), 0.05))), 0.62);
    const gamma = float(1).div(sqrt(float(1).sub(beta.mul(beta))));
    const g = opts.emerge
      ? float(0.75).add(float(0.45).mul(float(1).sub(t)))
      : float(1).div(gamma.mul(float(1).sub(beta.mul(dot(tangent, toCam))))).mul(sqrt(max(float(1).sub(float(1).div(max(r, 1.01))), 0)));
    const diskness = smoothstep(0.22, 0.7, t);
    const B = pow(g, 3).mul(1.6).add(0.25);
    const dcol = palette(log2(B.add(1e-3)).add(CONFIG.disk.colorShift).div(7.2)).mul(B);
    // in flight the dust cools from ice to lavender before it meets the disk, so a dim streak never reads as grey
    const flight = mix(lin("#E7F3FB").mul(0.9), lin("#979AEA").mul(1.15), smoothstep(0.05, 0.2, t));
    const col = mix(mix(restCol, flight, smoothstep(0, 0.08, t)), dcol, diskness).mul(brightness);
    const horizon = opts.emerge ? float(1).sub(smoothstep(0.85, 1, t)) : smoothstep(1.0, 1.55, r);
    // captions: hidden while the glyph itself is still drawn; finale: assembled dust stays until the handoff
    const appear = opts.emerge ? float(1) : smoothstep(0, 0.02, t);
    // energy conservation: each particle carries exactly the light of the text area it came from,
    // however large its disc or streak is drawn (effective quad area ≈ 0.42 · (len+2)(size+2))
    const sp = spacing.mul(dpr);
    const energy = sp.mul(sp).div(len.add(2).mul(size.add(2)).mul(0.42));
    const alpha = cov.mul(weight).mul(horizon).mul(appear).mul(energy).mul(handoff);
    const vCol = varying(col);
    const vAlpha = varying(alpha);
    // anti-aliased disc / capsule with a smooth gaussian falloff (never a square pixel)
    const c = varying(corner);
    const fall = exp(c.y.mul(c.y).mul(-3.2)).mul(exp(max(abs(c.x).sub(0.55), 0).pow(2).mul(-14)));
    m.fragmentNode = vec4(vCol.mul(vAlpha).mul(fall), 1);
    return m;
  };

  const meshes: THREE.Mesh[] = [];
  for (const img of (opts.emerge ? [0] : [0, 1]) as (0 | 1)[]) {
    const mesh = new THREE.Mesh(geo, makeMaterial(img));
    mesh.frustumCulled = false;
    mesh.visible = false;
    meshes.push(mesh);
  }

  return {
    meshes,
    count: data.count,
    /** Write this frame's parameters. */
    update(p: { viewport: [number, number]; dpr: number; tau: number; jitter: [number, number]; swapCam: Cam; cam: Cam; handoff?: number }) {
      const C = CONFIG.particles;
      held.viewport.set(p.viewport[0], p.viewport[1]);
      held.dpr.v = p.dpr;
      held.spacing.v = data.spacing;
      held.tau.v = p.tau;
      held.turns.set(C.turns[0], C.turns[1]);
      held.streak.v = C.streak;
      held.radius.v = C.radius;
      held.brightness.v = C.brightness;
      held.handoff.v = p.handoff ?? 1;
      held.jitter.set(p.jitter[0], p.jitter[1]);
      const s = p.swapCam, c = p.cam;
      held.sCamPos.set(...s.pos);
      held.sCamRight.set(...s.right);
      held.sCamUp.set(...s.up);
      held.sCamFwd.set(...s.fwd);
      held.sLens.set(s.tanF, s.aspect);
      held.sShift.set(s.shift[0], s.shift[1]);
      held.camPos.set(...c.pos);
      held.camRight.set(...c.right);
      held.camUp.set(...c.up);
      held.camFwd.set(...c.fwd);
      held.lens.set(c.tanF, c.aspect);
      held.shift.set(c.shift[0], c.shift[1]);
      held.disk.set(CONFIG.disk.outer, CONFIG.disk.spin);
    },
    dispose() {
      geo.dispose();
      meshes.forEach((m) => (m.material as THREE.Material).dispose());
    },
  };
}
export type Particles = ReturnType<typeof createParticles>;
