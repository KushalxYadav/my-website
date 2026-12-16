// @ts-nocheck — TSL node graph: three's TSL typings cannot express swizzles/overloads on generic nodes; runtime-validated.
// The black hole, as a TSL fragment shader (runs on WebGPU, or WebGL2 through the same node graph).
// Every pixel: build its ray, read its exact Schwarzschild path from the geodesic table, composite all
// disk crossings front to back (far side over the top, underside below, higher-order rings), then look
// up the real sky through the bent ray.
import * as THREE from "three/webgpu";
import {
  Fn, If, Loop, Break, float, int, vec2, vec3, vec4, ivec2, uniform, select, textureLoad, texture, screenUV,
  dFdx, dFdy, abs, max, min, clamp, floor, fract, exp, pow, sqrt, sin, cos, atan, log, log2, length, normalize,
  dot, cross, mix, smoothstep, mod, asin,
} from "three/tsl";
import { B_CRIT, CONFIG, NAVY, PALETTE } from "./config";
import { LUT, LUT_ROWS } from "./geodesics";
import { CELL_TEX_W, STAR_GRID, STAR_TEX_W } from "./stars";

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const lin = (hex: string) => {
  const c = new THREE.Color(hex); // three converts sRGB hex to linear working space
  return vec3(c.r, c.g, c.b);
};

/** All uniforms of the black-hole pass (the engine writes .value every frame). */
export function makeBlackHoleUniforms() {
  return {
    res: uniform(new THREE.Vector2(1, 1)),
    jitter: uniform(new THREE.Vector2(0, 0)),
    camPos: uniform(new THREE.Vector3(0, 0, 30)),
    camRight: uniform(new THREE.Vector3(1, 0, 0)),
    camUp: uniform(new THREE.Vector3(0, 1, 0)),
    camFwd: uniform(new THREE.Vector3(0, 0, -1)),
    tanF: uniform(0.42),
    aspect: uniform(1.6),
    shift: uniform(new THREE.Vector2(0, 0)),
    rCam: uniform(30),
    lapseInv: uniform(1),
    time: uniform(0),
    // disk
    rin: uniform(CONFIG.disk.inner),
    rout: uniform(CONFIG.disk.outer),
    thick: uniform(CONFIG.disk.thickness),
    spin: uniform(CONFIG.disk.spin),
    rotation: uniform(CONFIG.disk.rotation),
    flowPeriod: uniform(CONFIG.disk.flowPeriod),
    doppler: uniform(CONFIG.disk.dopplerPower),
    colorShift: uniform(CONFIG.disk.colorShift),
    diskBright: uniform(CONFIG.disk.brightness),
    emissivity: uniform(CONFIG.disk.emissivity),
    octaves: uniform(CONFIG.disk.octaves, "int"),
    angFreq: uniform(CONFIG.disk.angularFreq),
    radFreq: uniform(CONFIG.disk.radialFreq),
    lacA: uniform(CONFIG.disk.lacunarityA),
    lacR: uniform(CONFIG.disk.lacunarityR),
    sharp: uniform(CONFIG.disk.grooveSharpness),
    warp: uniform(CONFIG.disk.warp),
    density: uniform(CONFIG.disk.density),
    // rings
    ringBase: uniform(CONFIG.ring.base),
    ringWidth: uniform(CONFIG.ring.width),
    higherBoost: uniform(CONFIG.ring.higherOrderBoost),
    // per-step highlights
    hStars: uniform(1),
    hDisk: uniform(1),
    hLens: uniform(0),
    hLensPos: uniform(0),
    hRing: uniform(1),
    hHorizon: uniform(0),
    hCore: uniform(0),
    fade: uniform(1),
    // sky
    starGain: uniform(CONFIG.stars.gain),
    refMag: uniform(CONFIG.stars.refMag),
    starContrast: uniform(CONFIG.stars.contrast),
    starSize: uniform((CONFIG.stars.sizeArcsec / 3600) * (Math.PI / 180)),
    twinkle: uniform(CONFIG.stars.twinkle),
    milkyWay: uniform(CONFIG.stars.milkyWay),
    skyMat: uniform(new THREE.Matrix3()),
    navy: uniform(CONFIG.render.navyLift),
    volSamples: uniform(CONFIG.disk.volumeSamples, "int"),
    scrim: uniform(0), // darkens the hole (never the particles) behind the active caption
    scrimRect: uniform(new THREE.Vector4(0, 0, 0, 0)), // the caption's box in screen uv (x0, y0, x1, y1; y down)
    mobile: uniform(0),
  };
}
export type BHUniforms = ReturnType<typeof makeBlackHoleUniforms>;

export type BHTextures = {
  lut: THREE.DataTexture; // cols × rows, RG32F (u, du/dφ)
  meta: THREE.DataTexture; // rows × 1, RGBA32F (φ_end, φ_peri, φ_cam, captured)
  stars: THREE.DataTexture; // RGBA32F (dir, mag)
  starColors: THREE.DataTexture; // RGBA8 (rgb, phase)
  cells: THREE.DataTexture; // RGBA32F (start, count)
  milkyWay: THREE.Texture;
};

export function createBlackHoleNode(U: BHUniforms, T: BHTextures) {
  const COLS = LUT.cols;
  const ROWS_IN = LUT.rowsIn;
  const ROWS = LUT_ROWS;
  const BC = float(B_CRIT);
  const LN_IN = Math.log(LUT.dMin / B_CRIT);
  const LN_OUT = Math.log((LUT.bMax - B_CRIT) / LUT.dMin);
  const PAL = PALETTE.map(lin);

  const palette = Fn(([x]: [N]) => {
    const t = clamp(x, 0, 1).mul(4).toVar();
    const c = vec3(0).toVar();
    If(t.lessThan(1), () => c.assign(mix(PAL[0], PAL[1], t)))
      .ElseIf(t.lessThan(2), () => c.assign(mix(PAL[1], PAL[2], t.sub(1))))
      .ElseIf(t.lessThan(3), () => c.assign(mix(PAL[2], PAL[3], t.sub(2))))
      .Else(() => c.assign(mix(PAL[3], PAL[4], t.sub(3))));
    return c;
  }).setLayout({ name: "palette", type: "vec3", inputs: [{ name: "x", type: "float" }] });

  // fractional row of the geodesic table for impact parameter b (same formula as bToRow)
  const rowOf = Fn(([b]: [N]) => {
    const dIn = max(BC.sub(b), LUT.dMin);
    const rIn = min(float(ROWS_IN - 1), float(ROWS_IN - 1).mul(log(dIn.div(BC))).div(LN_IN));
    const dOut = max(b.sub(BC), LUT.dMin);
    const rOut = float(ROWS_IN).add(min(float(LUT.rowsOut - 1), float(LUT.rowsOut - 1).mul(log(dOut.div(LUT.dMin))).div(LN_OUT)));
    return select(b.lessThan(BC), rIn, rOut);
  }).setLayout({ name: "rowOf", type: "float", inputs: [{ name: "b", type: "float" }] });

  // cubic Hermite read of (u, du/dφ) in one row
  const readRow = Fn(([row, phi, phiEnd]: [N, N, N]) => {
    const c = clamp(phi.div(max(phiEnd, 1e-6)).mul(COLS - 1), 0, COLS - 1.001);
    const c0 = floor(c);
    const s = c.sub(c0);
    const ci = int(c0);
    const A = textureLoad(T.lut, ivec2(ci, row));
    const B = textureLoad(T.lut, ivec2(ci.add(1), row));
    const dh = phiEnd.div(COLS - 1);
    const s2 = s.mul(s);
    const s3 = s2.mul(s);
    const u = s3.mul(2).sub(s2.mul(3)).add(1).mul(A.x)
      .add(s3.sub(s2.mul(2)).add(s).mul(dh).mul(A.y))
      .add(s2.mul(3).sub(s3.mul(2)).mul(B.x))
      .add(s3.sub(s2).mul(dh).mul(B.y));
    const w = s2.mul(6).sub(s.mul(6)).mul(A.x).add(s.mul(6).sub(s2.mul(6)).mul(B.x)).div(dh)
      .add(s2.mul(3).sub(s.mul(4)).add(1).mul(A.y))
      .add(s2.mul(3).sub(s.mul(2)).mul(B.y));
    return vec2(u, w);
  }).setLayout({ name: "readRow", type: "vec2", inputs: [{ name: "row", type: "int" }, { name: "phi", type: "float" }, { name: "phiEnd", type: "float" }] });

  // cheap, well-distributed hash and 3D value noise
  const hash13 = Fn(([p]: [N]) => {
    const q = fract(p.mul(vec3(0.1031, 0.103, 0.0973))).toVar();
    q.addAssign(dot(q, q.yzx.add(33.33)));
    return fract(q.x.add(q.y).mul(q.z));
  }).setLayout({ name: "hash13", type: "float", inputs: [{ name: "p", type: "vec3" }] });
  const vnoise = Fn(([p]: [N]) => {
    const i = floor(p);
    const f = fract(p);
    const g = f.mul(f).mul(f.mul(-2).add(3));
    const n000 = hash13(i);
    const n100 = hash13(i.add(vec3(1, 0, 0)));
    const n010 = hash13(i.add(vec3(0, 1, 0)));
    const n110 = hash13(i.add(vec3(1, 1, 0)));
    const n001 = hash13(i.add(vec3(0, 0, 1)));
    const n101 = hash13(i.add(vec3(1, 0, 1)));
    const n011 = hash13(i.add(vec3(0, 1, 1)));
    const n111 = hash13(i.add(vec3(1, 1, 1)));
    return mix(mix(mix(n000, n100, g.x), mix(n010, n110, g.x), g.y), mix(mix(n001, n101, g.x), mix(n011, n111, g.x), g.y), g.z);
  }).setLayout({ name: "vnoise", type: "float", inputs: [{ name: "p", type: "vec3" }] });

  // Very anisotropic, domain-warped fbm: long along the orbit, hairline-thin across it.
  // Octaves finer than the pixel footprint fade to their mean (no aliasing, no shimmer).
  const grooves = Fn(([rr, ang, yn, fpR]: [N, N, N, N]) => {
    const ca = cos(ang);
    const sa = sin(ang);
    const warpN = vnoise(vec3(ca.mul(1.3), sa.mul(1.3), rr.mul(1.6).add(yn.mul(0.2))));
    const rw = rr.add(U.warp.mul(warpN.sub(0.5)));
    const acc = float(0).toVar();
    const norm = float(0).toVar();
    const amp = float(0.55).toVar();
    const A = U.angFreq.toVar();
    const R = U.radFreq.toVar();
    const mean = float(1).div(U.sharp.add(1));
    Loop({ start: int(0), end: U.octaves, type: "int", condition: "<" }, ({ i }: { i: N }) => {
      const wgt = float(1).sub(smoothstep(0.3, 1.0, fpR.mul(R)));
      If(wgt.lessThan(0.002), () => {
        acc.addAssign(amp.mul(mean));
        norm.addAssign(amp);
        Break();
      });
      const p = vec3(ca.mul(A).add(yn.mul(0.45)), sa.mul(A), rw.mul(R).add(float(i).mul(7.31)));
      const n = vnoise(p);
      const ridge = float(1).sub(abs(n.mul(2).sub(1)));
      const g = pow(ridge, U.sharp);
      acc.addAssign(amp.mul(mix(mean, g, wgt)));
      norm.addAssign(amp);
      amp.mulAssign(0.62);
      A.mulAssign(U.lacA);
      R.mulAssign(U.lacR);
    });
    return acc.div(max(norm, 1e-4));
  }).setLayout({ name: "grooves", type: "float", inputs: [{ name: "rr", type: "float" }, { name: "ang", type: "float" }, { name: "yn", type: "float" }, { name: "fpR", type: "float" }] });

  // Keplerian rotation with a two-phase flow map: turbulence shears into spirals but never winds up forever
  const diskTexture = Fn(([P, fpR]: [N, N]) => {
    const rr = length(P.xz);
    const ang = atan(P.z, P.x);
    const yn = P.y.div(U.thick.mul(rr));
    const omega = float(0.7071).mul(pow(rr, -1.5));
    const T = U.time.mul(U.rotation);
    const per = U.flowPeriod;
    const tA = mod(T, per);
    const tB = mod(T.add(per.mul(0.5)), per);
    const fadeA = smoothstep(0, per.mul(0.12), tA).mul(float(1).sub(smoothstep(per.mul(0.88), per, tA)));
    const fadeB = smoothstep(0, per.mul(0.12), tB).mul(float(1).sub(smoothstep(per.mul(0.88), per, tB)));
    const wA = fadeA.div(max(fadeA.add(fadeB), 1e-4));
    const tex = float(0).toVar();
    If(wA.greaterThan(0.001), () => {
      tex.addAssign(wA.mul(grooves(rr, ang.sub(U.spin.mul(omega).mul(tA)), yn, fpR)));
    });
    If(wA.lessThan(0.999), () => {
      tex.addAssign(float(1).sub(wA).mul(grooves(rr, ang.sub(U.spin.mul(omega).mul(tB)).add(2.1), yn, fpR)));
    });
    return tex;
  }).setLayout({ name: "diskTexture", type: "float", inputs: [{ name: "P", type: "vec3" }, { name: "fpR", type: "float" }] });

  return Fn(() => {
    /* ---------- the ray ---------- */
    const uv = screenUV.add(U.jitter.div(U.res));
    const ndc = vec2(uv.x.mul(2).sub(1), float(1).sub(uv.y.mul(2)));
    const s = ndc.sub(U.shift);
    const d0 = normalize(U.camFwd.add(U.camRight.mul(s.x.mul(U.aspect).mul(U.tanF))).add(U.camUp.mul(s.y.mul(U.tanF))));
    // step 3: a soft refractive wave rolls over the disk
    const wave = U.hLens.mul(exp(s.x.sub(U.hLensPos).div(0.32).pow(2).negate()));
    const d = normalize(d0.add(U.camUp.mul(wave.mul(0.0035).mul(sin(s.y.mul(9).add(s.x.mul(4)))))));

    const rhat = U.camPos.div(U.rCam);
    const cosT = dot(d, rhat);
    const tang = d.sub(rhat.mul(cosT));
    const sinT = length(tang);
    const b = U.rCam.mul(sinT).mul(U.lapseInv); // impact parameter (static observer at r_cam)
    const e1 = rhat;
    const e2 = tang.div(max(sinT, 1e-7));
    const inward = cosT.lessThan(0);
    const inside = b.lessThan(BC);

    /* ---------- path from the geodesic table (two neighbouring b rows) ---------- */
    const rf = rowOf(b);
    const i0 = int(floor(rf));
    const i1 = select(inside, min(i0.add(1), ROWS_IN - 1), min(i0.add(1), ROWS - 1));
    const fr = fract(rf);
    const m0 = textureLoad(T.meta, ivec2(i0, 0));
    const m1 = textureLoad(T.meta, ivec2(i1, 0));
    // where the camera sits on each row's path, and which way the photon moves through the table
    const backwards = inward.not().and(inside); // outgoing ray below b_c: retrace the infall branch outwards
    const start0 = select(inward.or(inside), m0.z, m0.y.mul(2).sub(m0.z));
    const start1 = select(inward.or(inside), m1.z, m1.y.mul(2).sub(m1.z));
    const sgn = select(backwards, float(-1), float(1));
    const end0 = select(backwards, m0.z, m0.x.sub(start0));
    const end1 = select(backwards, m1.z, m1.x.sub(start1));
    const aEnd = mix(end0, end1, fr);
    const captured = inward.and(inside);

    // escape direction (asymptotic) and its pixel footprint (top level: derivatives need uniform flow)
    const dInf = e1.mul(cos(aEnd)).add(e2.mul(sin(aEnd)));
    const fpStar = max(length(dFdx(dInf)), length(dFdy(dInf))).toVar();
    const gb = max(length(vec2(dFdx(b), dFdy(b))), 1e-6).toVar(); // |∇b| per pixel
    const ge2 = max(length(dFdx(e2)), length(dFdy(e2))).toVar();

    /* ---------- disk crossings, front to back ---------- */
    const col = vec3(0).toVar();
    const alpha = float(0).toVar();
    const a0 = mod(atan(e1.y.negate(), e2.y), Math.PI);
    Loop({ start: int(0), end: int(7), type: "int", condition: "<" }, ({ i }: { i: N }) => {
      const ak = a0.add(float(i).mul(Math.PI));
      If(ak.greaterThanEqual(aEnd).or(alpha.greaterThan(0.985)), () => {
        Break();
      });
      const A0 = readRow(i0, start0.add(sgn.mul(ak)), m0.x);
      const A1 = readRow(i1, start1.add(sgn.mul(ak)), m1.x);
      const u = max(mix(A0.x, A1.x, fr), 1e-5);
      const r = float(1).div(u);
      If(r.greaterThan(U.rin.mul(0.97)).and(r.lessThan(U.rout.mul(1.02))), () => {
        const radial = e1.mul(cos(ak)).add(e2.mul(sin(ak)));
        const perp = e2.mul(cos(ak)).sub(e1.mul(sin(ak)));
        const X = radial.mul(r);
        const dudA = mix(A0.y, A1.y, fr).mul(sgn);
        const drdA = dudA.negate().div(u.mul(u));
        const Tn = normalize(radial.mul(drdA).add(perp.mul(r)));
        const toCam = Tn.negate();
        // pixel footprint in disk radius: through b (table derivative) and through the plane's tilt
        const fpR = max(gb.mul(r.mul(r)).mul(abs(A1.x.sub(A0.x))).div(max(abs(rowB(i1).sub(rowB(i0))), 1e-7)), r.mul(ge2)).mul(0.9);

        // Doppler beaming × gravitational redshift (Keplerian circular orbit)
        const tangent = normalize(vec3(X.z.negate(), 0, X.x)).mul(U.spin);
        const beta = min(sqrt(float(0.5).div(max(r.sub(1), 0.05))), 0.62);
        const gamma = float(1).div(sqrt(float(1).sub(beta.mul(beta))));
        const delta = float(1).div(gamma.mul(float(1).sub(beta.mul(dot(tangent, toCam)))));
        const grav = sqrt(max(float(1).sub(float(1).div(r)), 0));
        const g = delta.mul(grav);
        const beam = pow(g, U.doppler);
        // higher-order images (the thin rings) can be flared on their own
        const order = float(i);
        const boost = float(1).add(U.higherBoost.mul(U.hRing).mul(smoothstep(0.5, 1.5, order)));

        // a thin volumetric slab sampled along the ray (3 samples, fewer if the frame budget is tight)
        const L = U.thick.mul(r).div(max(abs(Tn.y), 0.18));
        const slab = (ts: number[]) => {
          const seg = L.mul(2).div(ts.length);
          for (const t of ts) {
            const P = X.add(Tn.mul(L.mul(t)));
            const rr = length(P.xz);
            const window = smoothstep(U.rin, U.rin.add(0.25), rr).mul(float(1).sub(smoothstep(U.rout.sub(2.6), U.rout, rr)));
            const vert = exp(P.y.div(U.thick.mul(rr)).pow(2).mul(-1.6));
            const tex = diskTexture(P, fpR);
            const dens = U.density.mul(window).mul(vert).mul(tex.mul(1.4).add(0.12));
            const a = float(1).sub(exp(dens.mul(seg).mul(-3.0).div(U.thick.mul(rr).add(1e-3))));
            const x = U.rin.div(rr);
            const emis = U.emissivity.mul(x.mul(x).mul(x)).mul(max(float(1).sub(sqrt(x)), 0)).mul(pow(tex, 1.3).mul(1.9).add(0.05)).mul(window).mul(vert);
            const B = emis.mul(beam).mul(U.diskBright).mul(U.hDisk).mul(boost);
            // colour by final brightness: deep violet → violet → lavender → ice → ice white
            const pal = palette(log2(B.add(1e-4)).add(U.colorShift).div(7.2));
            col.addAssign(float(1).sub(alpha).mul(pal).mul(B).mul(a));
            alpha.addAssign(float(1).sub(alpha).mul(a));
          }
        };
        If(U.volSamples.greaterThanEqual(3), () => slab([-0.6667, 0, 0.6667]))
          .ElseIf(U.volSamples.equal(2), () => slab([-0.5, 0.5]))
          .Else(() => slab([0]));
      });
    });

    /* ---------- what lies beyond ---------- */
    const bg = vec3(0).toVar();
    If(captured, () => {
      // event horizon: a violet hairline just inside the shadow edge
      const insideBy = BC.sub(b);
      bg.addAssign(palette(0.22).mul(exp(insideBy.div(gb.mul(1.6)).negate())).mul(U.hHorizon).mul(1.2));
      bg.addAssign(palette(0.1).mul(exp(insideBy.div(0.25).negate())).mul(U.hHorizon).mul(0.05));
      // singularity: a pinprick at the very centre
      const cb = b.div(gb.mul(1.2));
      bg.addAssign(palette(1).mul(exp(cb.mul(cb).negate())).mul(U.hCore).mul(6));
    }).Else(() => {
      // photon ring: rays that skim the photon sphere, a hairline about a pixel wide
      const dB = b.sub(BC).sub(gb.mul(0.6)).div(gb.mul(U.ringWidth));
      const side = float(0.65).add(float(0.35).mul(clamp(U.spin.negate().mul(dot(e2, U.camRight)), -1, 1)));
      bg.addAssign(palette(1).mul(exp(dB.mul(dB).negate())).mul(U.ringBase).mul(U.hRing).mul(side));
      // the real sky through the bent ray
      const cel = normalize(U.skyMat.mul(dInf));
      const ax = abs(cel);
      const face = int(0).toVar();
      const fu = float(0).toVar();
      const fv = float(0).toVar();
      If(ax.x.greaterThanEqual(ax.y).and(ax.x.greaterThanEqual(ax.z)), () => {
        face.assign(select(cel.x.greaterThan(0), int(0), int(1)));
        fu.assign(cel.y.div(ax.x));
        fv.assign(cel.z.div(ax.x));
      }).ElseIf(ax.y.greaterThanEqual(ax.z), () => {
        face.assign(select(cel.y.greaterThan(0), int(2), int(3)));
        fu.assign(cel.x.div(ax.y));
        fv.assign(cel.z.div(ax.y));
      }).Else(() => {
        face.assign(select(cel.z.greaterThan(0), int(4), int(5)));
        fu.assign(cel.x.div(ax.z));
        fv.assign(cel.y.div(ax.z));
      });
      const G = STAR_GRID;
      const cx = clamp(int(floor(fu.mul(0.5).add(0.5).mul(G))), 0, G - 1);
      const cy = clamp(int(floor(fv.mul(0.5).add(0.5).mul(G))), 0, G - 1);
      const cell = face.mul(G * G).add(cy.mul(G)).add(cx);
      const cd = textureLoad(T.cells, ivec2(cell.mod(CELL_TEX_W), cell.div(CELL_TEX_W)));
      const startE = int(cd.x);
      const count = int(cd.y);
      const sig2 = U.starSize.mul(U.starSize).add(fpStar.mul(fpStar).mul(0.45));
      const pix = float(2).mul(U.tanF).div(U.res.y);
      const norm = pix.mul(pix).div(sig2.mul(6.2832));
      const stars = vec3(0).toVar();
      Loop({ start: int(0), end: count, type: "int", condition: "<" }, ({ i }: { i: N }) => {
        const e = startE.add(i);
        const sd = textureLoad(T.stars, ivec2(e.mod(STAR_TEX_W), e.div(STAR_TEX_W)));
        // θ² from |a × b|² (= sin²θ): no catastrophic cancellation at pixel-sized angles, unlike 1 − cos θ
        const cr = cross(cel, sd.xyz);
        const dd = dot(cr, cr);
        If(dd.lessThan(sig2.mul(18)).and(dot(cel, sd.xyz).greaterThan(0)), () => {
          const sc = textureLoad(T.starColors, ivec2(e.mod(STAR_TEX_W), e.div(STAR_TEX_W)));
          const flux = pow(10, sd.w.sub(U.refMag).mul(U.starContrast).mul(-0.4)).mul(U.starGain);
          const tw = float(1).add(U.twinkle.mul(sin(U.time.mul(sc.w.mul(2).add(1.1)).add(sc.w.mul(40)))));
          stars.addAssign(sc.xyz.mul(flux).mul(tw).mul(norm).mul(exp(dd.div(sig2.mul(2)).negate())));
        });
      });
      bg.addAssign(stars.mul(U.hStars));

      // the Milky Way, very faint and desaturated
      const lon = atan(cel.y, cel.x);
      const lat = asin(clamp(cel.z, -1, 1));
      const mwUV = vec2(lon.div(Math.PI * 2).add(0.5), float(0.5).add(lat.div(Math.PI)));
      const lod = max(log2(fpStar.mul(2048 / (Math.PI * 2))), 0);
      const mw = texture(T.milkyWay, mwUV).level(lod).r;
      bg.addAssign(vec3(0.66, 0.72, 1.0).mul(mw.mul(mw)).mul(U.milkyWay).mul(U.hStars));
      // navy lift, only near the light
      bg.addAssign(lin(NAVY).mul(exp(b.sub(BC).div(6).negate())).mul(U.navy));
    });

    const outCol = col.add(float(1).sub(alpha).mul(bg)).toVar();
    // caption scrim: darkens the hole behind the active caption (desktop: left, mobile: bottom)
    // a soft box around the caption's real layout box: brightness is capped there rather than scaled,
    // because the disk is far too bright in HDR for any fixed percentage to make text readable
    const sp = screenUV.mul(U.res);
    const sq = max(max(U.scrimRect.xy.mul(U.res).sub(sp), sp.sub(U.scrimRect.zw.mul(U.res))), vec2(0, 0));
    const m = float(1).sub(smoothstep(0, U.res.y.mul(0.24), length(sq)));
    const k = U.scrim.mul(m).mul(m);
    const lum = dot(outCol, vec3(0.2126, 0.7152, 0.0722));
    // scale, then a soft cap: keeps the streak structure (monotonic) but never brighter than ~0.02
    const capped = outCol.mul(float(0.03).div(float(1).add(lum.mul(1.5))));
    return vec4(mix(outCol, capped, k).mul(U.fade), 1);
  })();

  // b of a table row (log spacing), used for the footprint derivative
  function rowB(row: N) {
    const rf = float(row);
    const inside = rf.lessThan(ROWS_IN);
    const tIn = rf.div(ROWS_IN - 1);
    const bIn = BC.sub(BC.mul(exp(tIn.mul(LN_IN))));
    const tOut = rf.sub(ROWS_IN).div(LUT.rowsOut - 1);
    const bOut = BC.add(float(LUT.dMin).mul(exp(tOut.mul(LN_OUT))));
    return select(inside, bIn, bOut);
  }
}
