// Schwarzschild null geodesics, integrated with adaptive RK4 once per impact parameter b.
//
// Light paths around a non-rotating black hole are planar and depend only on b, so instead of
// re-integrating 300–500 steps for every pixel, each b gets one high-accuracy integration
// (thousands of tiny steps near the photon sphere). Pixels then read their path from the table.
//
// Orbit equation (M = 0.5, u = 1/r, φ = angle swept in the orbital plane):
//   d²u/dφ² = -u + 3M u² = -u + 1.5 u²        first integral: (du/dφ)² = 1/b² - u² + u³
// A row integrates a photon arriving from infinity (u = 0, du/dφ = 1/b) until it either
// falls through the horizon (u = 1) or escapes again (u = 0).

import { B_CRIT } from "./config";

export const LUT = {
  rowsIn: 512, // b < b_c (captured)
  rowsOut: 1536, // b > b_c (escape)
  cols: 1024,
  dMin: 1e-6, // closest |b - b_c| resolved (float32 limit of a per-pixel b)
  bMax: 64,
};
export const LUT_ROWS = LUT.rowsIn + LUT.rowsOut;

/** Row index → impact parameter (log-spaced in |b - b_c|, densest at the photon sphere). */
export function rowToB(row: number): number {
  if (row < LUT.rowsIn) {
    const t = row / (LUT.rowsIn - 1);
    return B_CRIT - B_CRIT * Math.pow(LUT.dMin / B_CRIT, t);
  }
  const t = (row - LUT.rowsIn) / (LUT.rowsOut - 1);
  return B_CRIT + LUT.dMin * Math.pow((LUT.bMax - B_CRIT) / LUT.dMin, t);
}

/** Impact parameter → fractional row (the shader uses the same formula). */
export function bToRow(b: number): number {
  if (b < B_CRIT) {
    const d = Math.max(B_CRIT - b, LUT.dMin);
    return Math.min(LUT.rowsIn - 1, ((LUT.rowsIn - 1) * Math.log(d / B_CRIT)) / Math.log(LUT.dMin / B_CRIT));
  }
  const d = Math.max(b - B_CRIT, LUT.dMin);
  return LUT.rowsIn + Math.min(LUT.rowsOut - 1, ((LUT.rowsOut - 1) * Math.log(d / LUT.dMin)) / Math.log((LUT.bMax - B_CRIT) / LUT.dMin));
}

export type GeodesicTables = {
  uw: Float32Array; // rows × cols × 2: (u, du/dφ) on a uniform φ grid from 0 to φ_end
  meta: Float32Array; // rows × 4: (φ_end, φ_peri or -1, captured 0/1, b)
};

const MAX_PHI = 48;

/** Integrate one row. Writes cols samples of (u, du/dφ) and returns [φ_end, φ_peri, captured]. */
function integrateRow(b: number, cols: number, out: Float32Array, offset: number, scratch: { phi: Float64Array; u: Float64Array; w: Float64Array }) {
  const f = (u: number) => -u + 1.5 * u * u;
  let u = 0;
  let w = 1 / Math.max(b, 1e-4);
  let phi = 0;
  let n = 0;
  const { phi: P, u: U, w: Wd } = scratch;
  const push = () => {
    P[n] = phi;
    U[n] = u;
    Wd[n] = w;
    n++;
  };
  push();
  let phiEnd = 0;
  let phiPeri = -1;
  let captured = false;
  while (true) {
    // adaptive step: tiny where u changes fast (steep infall, near the horizon), ≤ 0.002 rad elsewhere
    const h = Math.min(0.002, 0.004 / (Math.abs(w) + 1e-3), 0.002 / Math.max(u, 0.05));
    // RK4 on (u, w)
    const k1u = w, k1w = f(u);
    const k2u = w + 0.5 * h * k1w, k2w = f(u + 0.5 * h * k1u);
    const k3u = w + 0.5 * h * k2w, k3w = f(u + 0.5 * h * k2u);
    const k4u = w + h * k3w, k4w = f(u + h * k3u);
    const nu = u + (h / 6) * (k1u + 2 * k2u + 2 * k3u + k4u);
    const nw = w + (h / 6) * (k1w + 2 * k2w + 2 * k3w + k4w);
    const nphi = phi + h;
    if (phiPeri < 0 && w > 0 && nw <= 0) phiPeri = phi + h * (w / (w - nw));
    if (nu >= 1) {
      // horizon: interpolate the exact crossing
      phiEnd = phi + h * ((1 - u) / (nu - u));
      u = 1;
      w = nw;
      phi = phiEnd;
      push();
      captured = true;
      break;
    }
    if (nu <= 0 && nphi > 0.01) {
      phiEnd = phi + h * (u / (u - nu));
      u = 0;
      w = nw;
      phi = phiEnd;
      push();
      break;
    }
    u = nu;
    w = nw;
    phi = nphi;
    if (n >= P.length - 1 || phi > MAX_PHI) {
      // a ray this close to the photon sphere never resolves within the table: treat as captured
      phiEnd = phi;
      captured = true;
      push();
      break;
    }
    push();
  }
  // resample onto a uniform grid with cubic Hermite (exact derivatives)
  let j = 0;
  for (let c = 0; c < cols; c++) {
    const pc = (phiEnd * c) / (cols - 1);
    while (j < n - 2 && P[j + 1] < pc) j++;
    const p0 = P[j], p1 = P[j + 1];
    const dh = p1 - p0 || 1e-9;
    const t = Math.min(1, Math.max(0, (pc - p0) / dh));
    const t2 = t * t, t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
    const uu = h00 * U[j] + h10 * dh * Wd[j] + h01 * U[j + 1] + h11 * dh * Wd[j + 1];
    // derivative of the Hermite interpolant
    const d00 = 6 * t2 - 6 * t, d10 = 3 * t2 - 4 * t + 1, d01 = -6 * t2 + 6 * t, d11 = 3 * t2 - 2 * t;
    const ww = (d00 * U[j] + d01 * U[j + 1]) / dh + d10 * Wd[j] + d11 * Wd[j + 1];
    out[offset + c * 2] = uu;
    out[offset + c * 2 + 1] = ww;
  }
  return [phiEnd, phiPeri, captured ? 1 : 0] as const;
}

export function buildTables(onProgress?: (p: number) => void): GeodesicTables {
  const rows = LUT_ROWS;
  const cols = LUT.cols;
  const uw = new Float32Array(rows * cols * 2);
  const meta = new Float32Array(rows * 4);
  const cap = 200000;
  const scratch = { phi: new Float64Array(cap), u: new Float64Array(cap), w: new Float64Array(cap) };
  for (let r = 0; r < rows; r++) {
    const b = rowToB(r);
    const [phiEnd, phiPeri, captured] = integrateRow(b, cols, uw, r * cols * 2, scratch);
    meta[r * 4] = phiEnd;
    meta[r * 4 + 1] = phiPeri;
    meta[r * 4 + 2] = captured;
    meta[r * 4 + 3] = b;
    if (onProgress && (r & 63) === 0) onProgress(r / rows);
  }
  return { uw, meta };
}

/** Hermite read of row r at angle φ (same as the shader). */
export function sampleRow(t: GeodesicTables, r: number, phi: number): [number, number] {
  const cols = LUT.cols;
  const phiEnd = t.meta[r * 4];
  const c = Math.min(cols - 1.0001, Math.max(0, (phi / Math.max(phiEnd, 1e-9)) * (cols - 1)));
  const c0 = Math.floor(c);
  const s = c - c0;
  const dh = phiEnd / (cols - 1);
  const o = (r * cols + c0) * 2;
  const u0 = t.uw[o], w0 = t.uw[o + 1], u1 = t.uw[o + 2], w1 = t.uw[o + 3];
  const s2 = s * s, s3 = s2 * s;
  const u = (2 * s3 - 3 * s2 + 1) * u0 + (s3 - 2 * s2 + s) * dh * w0 + (-2 * s3 + 3 * s2) * u1 + (s3 - s2) * dh * w1;
  const w = ((6 * s2 - 6 * s) * u0 + (-6 * s2 + 6 * s) * u1) / dh + (3 * s2 - 4 * s + 1) * w0 + (3 * s2 - 2 * s) * w1;
  return [u, w];
}

/**
 * Per camera distance: for every row, the angle φ_cam at which the inbound photon passes the camera
 * (u = 1/r_cam). Output rows × 4: (φ_end, φ_peri, φ_cam, captured). Cheap: run whenever the camera moves.
 */
export function cameraMeta(t: GeodesicTables, rCam: number, out: Float32Array) {
  const u0 = 1 / rCam;
  const rows = LUT_ROWS;
  for (let r = 0; r < rows; r++) {
    const phiEnd = t.meta[r * 4];
    const phiPeri = t.meta[r * 4 + 1];
    const captured = t.meta[r * 4 + 2];
    const hi = phiPeri > 0 ? phiPeri : phiEnd; // inbound branch: u rises monotonically up to here
    const cols = LUT.cols;
    const base = r * cols * 2;
    const dh = phiEnd / (cols - 1);
    const cHi = Math.min(cols - 1, Math.floor(hi / dh));
    let phiCam: number;
    if (t.uw[base + cHi * 2] <= u0 && sampleRow(t, r, hi)[0] <= u0) phiCam = hi; // unreachable b for this camera: clamp
    else {
      // binary search the stored samples, then polish with Newton on the Hermite interpolant
      let lo = 0, top = cHi;
      while (top - lo > 1) {
        const mid = (lo + top) >> 1;
        if (t.uw[base + mid * 2] < u0) lo = mid;
        else top = mid;
      }
      let phi = (lo + 0.5) * dh;
      for (let k = 0; k < 4; k++) {
        const [u, w] = sampleRow(t, r, phi);
        if (Math.abs(w) < 1e-9) break;
        phi = Math.min(hi, Math.max(0, phi - (u - u0) / w));
      }
      phiCam = phi;
    }
    out[r * 4] = phiEnd;
    out[r * 4 + 1] = phiPeri;
    out[r * 4 + 2] = phiCam;
    out[r * 4 + 3] = captured;
  }
}
