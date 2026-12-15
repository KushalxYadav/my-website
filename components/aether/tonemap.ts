// JS ports of three's AgX / ACES (same matrices, column-major like TSL), plus a numeric inverse:
// particles leave the text with the HDR colour that tone-maps exactly to the caption's display colour.

type V = [number, number, number];
// column-major 3×3 · v
const mul = (c0: V, c1: V, c2: V, v: V): V => [
  c0[0] * v[0] + c1[0] * v[1] + c2[0] * v[2],
  c0[1] * v[0] + c1[1] * v[1] + c2[1] * v[2],
  c0[2] * v[0] + c1[2] * v[1] + c2[2] * v[2],
];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function agx(c: V, exposure = 1): V {
  let v = c.map((x) => x * exposure) as V;
  v = mul([0.6274, 0.0691, 0.0164], [0.3293, 0.9195, 0.088], [0.0433, 0.0113, 0.8956], v);
  v = mul([0.856627153315983, 0.137318972929847, 0.11189821299995], [0.0951212405381588, 0.761241990602591, 0.0767994186031903], [0.0482516061458583, 0.101439036467562, 0.811302368396859], v);
  const minEv = -12.47393, maxEv = 4.026069;
  v = v.map((x) => clamp01((Math.log2(Math.max(x, 1e-10)) - minEv) / (maxEv - minEv))) as V;
  v = v.map((x) => {
    const x2 = x * x, x4 = x2 * x2;
    return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  }) as V;
  v = mul([1.1271005818144368, -0.1413297634984383, -0.14132976349843826], [-0.11060664309660323, 1.157823702216272, -0.11060664309660294], [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405], v);
  v = v.map((x) => Math.pow(Math.max(0, x), 2.2)) as V;
  v = mul([1.6605, -0.1246, -0.0182], [-0.5876, 1.1329, -0.1006], [-0.0728, -0.0083, 1.1187], v);
  return v.map(clamp01) as V;
}

export function aces(c: V, exposure = 1): V {
  let v = c.map((x) => (x * exposure) / 0.6) as V;
  v = mul([0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777], v);
  v = v.map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081)) as V;
  v = mul([1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602], v);
  return v.map(clamp01) as V;
}

const srgbToLinear = (x: number) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));

/** HDR linear colour that the chosen tone mapper turns into the given display colour (hex). */
export function invertToneMap(hex: string, mode: "agx" | "aces", exposure: number): V {
  const n = parseInt(hex.replace("#", ""), 16);
  const target = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => Math.min(srgbToLinear(x / 255), 0.95)) as V;
  const f = mode === "agx" ? agx : aces;
  let x = [...target] as V;
  for (let i = 0; i < 80; i++) {
    const y = f(x, exposure);
    x = x.map((v, k) => Math.min(60, Math.max(1e-6, v * Math.pow(target[k] / Math.max(y[k], 1e-6), 0.6)))) as V;
  }
  return x;
}
