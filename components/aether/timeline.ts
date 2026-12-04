import { AE, TL } from "./config";

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Expo-out style ease: fast start, long settle, no overshoot. */
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3.2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type V3 = [number, number, number];
export type Cam = {
  pos: V3;
  right: V3;
  up: V3;
  fwd: V3;
  tanF: number;
  aspect: number;
  shift: [number, number];
  dist: number;
};

const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Camera for step position P. Static from P = 6 on (the finale happens in the dark). */
export function cameraAt(P: number, aspect: number, mobile: boolean, reduced = false): Cam {
  const u = reduced ? 0.3 : clamp01(P / 6);
  // log-space dolly: constant perceived approach speed, gently eased
  const e = u * 0.72 + smooth(0, 1, u) * 0.28;
  const dist = Math.exp(lerp(Math.log(AE.camDistStart), Math.log(AE.camDistEnd), e));
  const elev = (lerp(AE.camElevStart, AE.camElevEnd, e) * Math.PI) / 180;
  const roll = (lerp(AE.camRollStart, AE.camRollEnd, e) * Math.PI) / 180;
  const pos: V3 = [0, dist * Math.sin(elev), dist * Math.cos(elev)];
  const fwd = norm([-pos[0], -pos[1], -pos[2]]);
  let right = norm(cross(fwd, [0, 1, 0]));
  let up = cross(right, fwd);
  // roll around the view axis
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const r2: V3 = [right[0] * cr + up[0] * sr, right[1] * cr + up[1] * sr, right[2] * cr + up[2] * sr];
  const u2: V3 = [up[0] * cr - right[0] * sr, up[1] * cr - right[1] * sr, up[2] * cr - right[2] * sr];
  right = r2;
  up = u2;
  const base = mobile ? AE.holeShiftMobile : AE.holeShiftDesktop;
  const toCentre = reduced ? 0 : smooth(4.55, 5.5, P);
  const shift: [number, number] = [base[0] * (1 - toCentre), base[1] * (1 - toCentre)];
  return { pos, right, up, fwd, tanF: Math.tan(((AE.fovDeg / 2) * Math.PI) / 180), aspect, shift, dist };
}

/** Project a world point to css px with a camera. */
export function project(cam: Cam, w: V3, vw: number, vh: number): [number, number] {
  const q: V3 = [w[0] - cam.pos[0], w[1] - cam.pos[1], w[2] - cam.pos[2]];
  const z = q[0] * cam.fwd[0] + q[1] * cam.fwd[1] + q[2] * cam.fwd[2];
  const x = (q[0] * cam.right[0] + q[1] * cam.right[1] + q[2] * cam.right[2]) / (z * cam.tanF * cam.aspect) + cam.shift[0];
  const y = (q[0] * cam.up[0] + q[1] * cam.up[1] + q[2] * cam.up[2]) / (z * cam.tanF) + cam.shift[1];
  return [((x + 1) / 2) * vw, ((1 - y) / 2) * vh];
}

const bump = (i: number, P: number) => smooth(i - 0.15, i + 0.2, P) * (1 - smooth(i + 0.85, i + 1.1, P));

export type Frame = {
  P: number;
  stars: number;
  disk: number;
  lens: number;
  lensPos: number;
  ring: number;
  horizon: number;
  core: number;
  exposure: number; // black-hole exposure (finale fades it to 0)
  scrim: number; // darkening behind the active caption
  captionTau: number[]; // 0..1 dissolve progress per caption (0 = text, 1 = swallowed)
  wordmarkTau: number; // 0 = text, 1 = still inside the hole
};

/** Everything the renderer needs, as a pure function of P: scrolling back plays it in reverse. */
export function frameAt(P: number): Frame {
  const feed = (i: number) => 0.22 * smooth(i + 0.8, i + 1.0, P); // swallowed captions feed their part
  const captionTau = [0, 1, 2, 3, 4, 5].map((i) => clamp01((P - (i + TL.swap)) / TL.fallLen));
  const f = TL.finale;
  return {
    P,
    stars: 0.55 + 0.9 * bump(0, P) + feed(0),
    disk: 0.8 + 0.55 * bump(1, P) + feed(1),
    lens: bump(2, P),
    lensPos: lerp(-1.3, 1.3, clamp01((P - 2.05) / 0.85)),
    ring: 0.45 + 1.8 * bump(3, P) + feed(3) * 2,
    horizon: 0.15 + bump(4, P) + feed(4),
    core: bump(5, P) + feed(5) * 0.6,
    exposure: (0.25 + 0.75 * smooth(-0.2, 0.25, P)) * (1 - smooth(f.fade[0], f.fade[1], P)),
    scrim: scrimAt(P, false),
    captionTau,
    wordmarkTau: 1 - clamp01((P - f.assemble[0]) / (f.assemble[1] - f.assemble[0])),
  };
}

/** Dark scrim behind the active caption, so the growing disk never fights the text. Fades as the text dissolves. */
export function scrimAt(P: number, reduced: boolean) {
  let m = 0;
  for (let i = 0; i < 6; i++) {
    const local = P - i;
    const appear = smooth(-0.15, 0.15, local);
    const leave = reduced ? smooth(0.8, 0.98, local) : smooth(TL.swap, TL.swap + TL.fallLen * 0.45, local);
    m = Math.max(m, appear * (1 - leave));
  }
  return m;
}

/** DOM caption light: focus pull in, hold, then instantly handed to the particles at the swap point. */
export function captionLight(i: number, P: number, reduced: boolean) {
  if (reduced) {
    const local = P - i;
    return smooth(-0.1, 0.15, local) * (1 - smooth(0.8, 0.98, local));
  }
  const local = P - i;
  const appear = i === 0 ? smooth(-0.12, 0.12, local) : smooth(TL.appear[0], TL.appear[1], local);
  return local < TL.swap ? appear : 0;
}
