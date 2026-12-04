// Inverse of three.js' ACES filmic fit, so text drawn in the HDR pipeline lands on the exact DOM colour.

function acesFit(c: number[]): number[] {
  const x = c.map((v) => v / 0.6);
  const a = [
    0.59719 * x[0] + 0.35458 * x[1] + 0.04823 * x[2],
    0.076 * x[0] + 0.90834 * x[1] + 0.01566 * x[2],
    0.0284 * x[0] + 0.13383 * x[1] + 0.83777 * x[2],
  ];
  const f = a.map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081));
  const o = [
    1.60475 * f[0] - 0.53108 * f[1] - 0.07367 * f[2],
    -0.10208 * f[0] + 1.10813 * f[1] - 0.00605 * f[2],
    -0.00327 * f[0] - 0.07276 * f[1] + 1.07602 * f[2],
  ];
  return o.map((v) => Math.min(1, Math.max(0, v)));
}

const srgb2lin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

/** HDR linear rgb that tone-maps to the given display colour (sRGB 0..1). */
export function invertAces(srgb: [number, number, number]): [number, number, number] {
  const t = srgb.map((v) => Math.min(srgb2lin(v), 0.93));
  if (t[0] + t[1] + t[2] < 1e-5) return [0, 0, 0];
  let x = [...t];
  for (let i = 0; i < 60; i++) {
    const y = acesFit(x);
    x = x.map((v, k) => (t[k] < 1e-6 ? 0 : Math.min(40, Math.max(1e-5, v * Math.pow(t[k] / Math.max(y[k], 1e-5), 0.7)))));
  }
  return [x[0], x[1], x[2]];
}

const luts = new Map<string, Float32Array>();
const LUT_N = 48;

/** HDR colour for text of `css` colour at anti-aliasing coverage `cov` (blended in display space, like the browser). */
export function textHdr(css: string, cov: number): [number, number, number] {
  let lut = luts.get(css);
  if (!lut) {
    const m = css.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255];
    const c: [number, number, number] = [m[0] / 255, m[1] / 255, m[2] / 255];
    lut = new Float32Array((LUT_N + 1) * 3);
    for (let i = 0; i <= LUT_N; i++) {
      const k = i / LUT_N;
      const h = invertAces([c[0] * k, c[1] * k, c[2] * k]);
      lut.set(h, i * 3);
    }
    luts.set(css, lut);
  }
  const f = Math.min(1, Math.max(0, cov)) * LUT_N;
  const i0 = Math.floor(f);
  const i1 = Math.min(LUT_N, i0 + 1);
  const w = f - i0;
  return [0, 1, 2].map((ch) => lut![i0 * 3 + ch] * (1 - w) + lut![i1 * 3 + ch] * w) as [number, number, number];
}
