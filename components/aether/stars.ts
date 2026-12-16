// Real stars: the Hipparcos catalogue (108k stars to magnitude 10) with true positions, magnitudes
// and B–V colours, binned into a cube-face grid so each pixel only tests the few stars of its cell.

export const STAR_GRID = 64; // cells per cube-face side
export const CELL_TEX_W = 256;
export const STAR_TEX_W = 2048;

export type StarTables = {
  stars: Float32Array; // entries × 4: celestial dir xyz, magnitude (sorted by cell, border stars duplicated)
  colors: Uint8Array; // entries × 4: rgb (blackbody from B–V), twinkle phase
  cells: Float32Array; // cells × 4: start, count
  entries: number;
  starTexH: number;
  cellTexH: number;
  count: number;
};

function octDecode(u16: number, v16: number): [number, number, number] {
  let x = (u16 / 65535) * 2 - 1;
  let y = (v16 / 65535) * 2 - 1;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * Math.sign(ox || 1);
    y = (1 - Math.abs(ox)) * Math.sign(y || 1);
  }
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}

/** Cube face + cell of a direction (the shader uses the same mapping). */
export function cellOf(d: [number, number, number]): number {
  const ax = Math.abs(d[0]), ay = Math.abs(d[1]), az = Math.abs(d[2]);
  let face: number, u: number, v: number;
  if (ax >= ay && ax >= az) {
    face = d[0] > 0 ? 0 : 1;
    u = d[1] / ax;
    v = d[2] / ax;
  } else if (ay >= az) {
    face = d[1] > 0 ? 2 : 3;
    u = d[0] / ay;
    v = d[2] / ay;
  } else {
    face = d[2] > 0 ? 4 : 5;
    u = d[0] / az;
    v = d[1] / az;
  }
  const G = STAR_GRID;
  const cx = Math.min(G - 1, Math.max(0, Math.floor((u * 0.5 + 0.5) * G)));
  const cy = Math.min(G - 1, Math.max(0, Math.floor((v * 0.5 + 0.5) * G)));
  return face * G * G + cy * G + cx;
}

export function buildStarTables(buf: ArrayBuffer, marginRad = 0.004): StarTables {
  const dv = new DataView(buf);
  const count = (buf.byteLength - 8) / 10;
  const G = STAR_GRID;
  const nCells = 6 * G * G;
  const lists: number[][] = Array.from({ length: nCells }, () => []);
  const dirs = new Float32Array(count * 3);
  const mags = new Float32Array(count);
  const rgb = new Uint8Array(count * 3);
  for (let i = 0; i < count; i++) {
    const o = 8 + i * 10;
    const d = octDecode(dv.getUint16(o, true), dv.getUint16(o + 2, true));
    dirs.set(d, i * 3);
    mags[i] = dv.getUint16(o + 4, true) / 1000 - 2;
    rgb[i * 3] = dv.getUint8(o + 6);
    rgb[i * 3 + 1] = dv.getUint8(o + 7);
    rgb[i * 3 + 2] = dv.getUint8(o + 8);
    // own cell plus any neighbour within the margin (so a pixel never has to look next door)
    const set = new Set<number>([cellOf(d)]);
    const t1 = Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const a: [number, number, number] = [d[1] * t1[2] - d[2] * t1[1], d[2] * t1[0] - d[0] * t1[2], d[0] * t1[1] - d[1] * t1[0]];
    const al = Math.hypot(...a);
    a[0] /= al; a[1] /= al; a[2] /= al;
    const bb: [number, number, number] = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      const ca = Math.cos(ang) * marginRad, sa = Math.sin(ang) * marginRad;
      set.add(cellOf([d[0] + a[0] * ca + bb[0] * sa, d[1] + a[1] * ca + bb[1] * sa, d[2] + a[2] * ca + bb[2] * sa]));
    }
    set.forEach((c) => lists[c].push(i));
  }
  const entries = lists.reduce((n, l) => n + l.length, 0);
  const starTexH = Math.ceil(entries / STAR_TEX_W);
  const cellTexH = Math.ceil(nCells / CELL_TEX_W);
  const stars = new Float32Array(STAR_TEX_W * starTexH * 4);
  const colors = new Uint8Array(STAR_TEX_W * starTexH * 4);
  const cells = new Float32Array(CELL_TEX_W * cellTexH * 4);
  let e = 0;
  for (let c = 0; c < nCells; c++) {
    cells[c * 4] = e;
    cells[c * 4 + 1] = lists[c].length;
    for (const i of lists[c]) {
      stars[e * 4] = dirs[i * 3];
      stars[e * 4 + 1] = dirs[i * 3 + 1];
      stars[e * 4 + 2] = dirs[i * 3 + 2];
      stars[e * 4 + 3] = mags[i];
      colors[e * 4] = rgb[i * 3];
      colors[e * 4 + 1] = rgb[i * 3 + 1];
      colors[e * 4 + 2] = rgb[i * 3 + 2];
      colors[e * 4 + 3] = (i * 97) & 255;
      e++;
    }
  }
  return { stars, colors, cells, entries, starTexH, cellTexH, count };
}

/** World → celestial rotation so the initial view looks at (RA, Dec). Column-major 3×3. */
export function skyMatrix(raDeg: number, decDeg: number, rollDeg: number): number[] {
  const ra = (raDeg * Math.PI) / 180, de = (decDeg * Math.PI) / 180, ro = (rollDeg * Math.PI) / 180;
  const fwd = [Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)];
  // celestial north projected onto the view plane is "up"
  let up = [-fwd[2] * fwd[0], -fwd[2] * fwd[1], 1 - fwd[2] * fwd[2]];
  const ul = Math.hypot(up[0], up[1], up[2]) || 1;
  up = up.map((v) => v / ul);
  let right = [fwd[1] * up[2] - fwd[2] * up[1], fwd[2] * up[0] - fwd[0] * up[2], fwd[0] * up[1] - fwd[1] * up[0]];
  const c = Math.cos(ro), s = Math.sin(ro);
  const r2 = right.map((v, i) => v * c + up[i] * s);
  const u2 = up.map((v, i) => v * c - right[i] * s);
  right = r2;
  up = u2;
  // world x → right, world y → up, world z → -fwd (the camera looks along -z)
  return [right[0], right[1], right[2], up[0], up[1], up[2], -fwd[0], -fwd[1], -fwd[2]];
}
