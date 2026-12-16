// Pure functions of the step position P ∈ [0, 7]: scrolling backwards replays everything in reverse.
import { CONFIG } from "./config";

export const STEPS = 7;
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** quart-out: fast start, long settle, no overshoot */
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 4);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type V3 = [number, number, number];
export type Cam = { pos: V3; right: V3; up: V3; fwd: V3; tanF: number; aspect: number; shift: [number, number]; dist: number };

const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Step zones (fractions of a step). */
export function zones() {
  const a = CONFIG.speed.appearRatio;
  const h = CONFIG.speed.holdRatio;
  return { appear: a, hold: h, dissolve: Math.max(0.05, 1 - a - h) };
}
/** Centre of step i's HOLD zone (where snapping and keyboard steps land). */
export function holdCentre(i: number) {
  if (i >= STEPS - 1) return STEPS - 1 + CONFIG.finale.sub[1] + (1 - CONFIG.finale.sub[1]) * 0.5;
  const z = zones();
  return i + z.appear + z.hold * 0.5;
}
export function inHold(P: number) {
  const i = Math.floor(P);
  if (i >= STEPS - 1) return P >= STEPS - 1 + CONFIG.finale.sub[1] - 0.02;
  const z = zones();
  const f = P - i;
  return f >= z.appear && f <= z.appear + z.hold;
}

/** The camera dollies in slowly across steps 1–6 and tilts so the disk opens up. Static in the finale. */
export function cameraAt(P: number, aspect: number, mobile: boolean, reduced = false): Cam {
  const C = CONFIG.camera;
  const u = reduced ? 0.25 : clamp01(P / 6);
  const e = u * 0.75 + smooth(0, 1, u) * 0.25;
  // portrait screens are narrow: stand further back as the camera closes in, so the shadow never overfills the width
  const portrait = Math.min(1.8, Math.max(1, 0.75 / aspect));
  const dist = Math.exp(lerp(Math.log(C.distStart), Math.log(C.distEnd), e)) * lerp(1, portrait, e);
  const elev = (lerp(C.elevStart, C.elevEnd, e) * Math.PI) / 180;
  const roll = (lerp(C.rollStart, C.rollEnd, e) * Math.PI) / 180;
  const pos: V3 = [0, dist * Math.sin(elev), dist * Math.cos(elev)];
  const fwd = norm([-pos[0], -pos[1], -pos[2]]);
  const r0 = norm(cross(fwd, [0, 1, 0]));
  const u0 = cross(r0, fwd);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const right: V3 = [r0[0] * cr + u0[0] * sr, r0[1] * cr + u0[1] * sr, r0[2] * cr + u0[2] * sr];
  const up: V3 = [u0[0] * cr - r0[0] * sr, u0[1] * cr - r0[1] * sr, u0[2] * cr - r0[2] * sr];
  const toCentre = reduced ? 0 : smooth(C.centreFrom, C.centreTo, P);
  const sx = mobile ? 0 : C.holeShiftX;
  const sy = mobile ? C.holeShiftMobileY : C.holeShiftY;
  return { pos, right, up, fwd, tanF: Math.tan(((C.fov / 2) * Math.PI) / 180), aspect, shift: [sx * (1 - toCentre), sy * (1 - toCentre)], dist };
}

/** Project a world point to css px. */
export function project(cam: Cam, w: V3, vw: number, vh: number): [number, number] {
  const q: V3 = [w[0] - cam.pos[0], w[1] - cam.pos[1], w[2] - cam.pos[2]];
  const z = q[0] * cam.fwd[0] + q[1] * cam.fwd[1] + q[2] * cam.fwd[2];
  const x = (q[0] * cam.right[0] + q[1] * cam.right[1] + q[2] * cam.right[2]) / (z * cam.tanF * cam.aspect) + cam.shift[0];
  const y = (q[0] * cam.up[0] + q[1] * cam.up[1] + q[2] * cam.up[2]) / (z * cam.tanF) + cam.shift[1];
  return [((x + 1) / 2) * vw, ((1 - y) / 2) * vh];
}

export type Timeline = {
  P: number;
  stars: number;
  disk: number;
  lens: number;
  lensPos: number;
  ring: number;
  horizon: number;
  core: number;
  fade: number; // black-hole exposure (finale fades to pure black)
  captionLight: number[]; // 0..1 per caption: gaining light / focus (1 = razor sharp)
  captionDissolve: number[]; // 0..1 per caption: 0 = text, 1 = swallowed
  wordmarkAssemble: number; // 0 = inside the hole, 1 = assembled
  wordmarkFocus: number;
  glint: number; // 0..1 sweep position
  sub: number;
};

/** Everything the scene needs, as a pure function of P. */
export function timelineAt(P: number, reduced = false): Timeline {
  const z = zones();
  const H = CONFIG.highlight;
  const bump = (i: number) => smooth(i - 0.05, i + z.appear, P) * (1 - smooth(i + 1 - z.dissolve * 0.3, i + 1.1, P));
  const feed = (i: number) => H.feed * smooth(i + 1 - z.dissolve * 0.25, i + 1, P);
  const captionLight: number[] = [];
  const captionDissolve: number[] = [];
  for (let i = 0; i < 6; i++) {
    const f = P - i;
    const appear = i === 0 ? smooth(-0.15, z.appear * 0.8, f) : easeOut((f - 0.02) / (z.appear * 0.85));
    const dStart = z.appear + z.hold;
    const dissolve = clamp01((f - dStart) / z.dissolve);
    if (reduced) {
      captionLight.push(smooth(0.02, z.appear, f) * (1 - smooth(1 - z.dissolve * 0.6, 1, f)));
      captionDissolve.push(0);
    } else {
      captionLight.push(f < 0 ? 0 : appear);
      captionDissolve.push(dissolve);
    }
  }
  const F = CONFIG.finale;
  const p6 = P - 6;
  const lensLocal = clamp01((P - (2 + z.appear * 0.5)) / (z.hold + z.appear * 0.5));
  return {
    P,
    stars: 0.55 + H.stars * bump(0) + feed(0),
    disk: 0.82 + H.disk * bump(1) + feed(1),
    lens: H.lensWave * bump(2),
    lensPos: lerp(-1.4, 1.4, easeOut(lensLocal)),
    ring: 0.6 + H.ringFlare * bump(3) + feed(3) * 3,
    horizon: 0.2 + H.horizon * bump(4) + feed(4) * 2,
    core: H.core * bump(5) + feed(5),
    fade: (0.15 + 0.85 * smooth(-0.25, 0.2, P)) * (1 - smooth(F.fade[0], F.fade[1], p6)),
    captionLight,
    captionDissolve,
    wordmarkAssemble: reduced ? smooth(F.assemble[0], F.assemble[1], p6) : clamp01((p6 - F.assemble[0]) / (F.assemble[1] - F.assemble[0])),
    wordmarkFocus: smooth(F.focus[0], F.focus[1], p6),
    glint: clamp01((p6 - F.glint[0]) / (F.glint[1] - F.glint[0])),
    sub: smooth(F.sub[0], F.sub[1], p6),
  };
}
