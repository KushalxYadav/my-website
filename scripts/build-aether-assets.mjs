// Builds the static assets for the ΛETHER scene into public/aether/.
//   node scripts/build-aether-assets.mjs
// - stars.bin      Hipparcos catalogue (via d3-celestial, BSD-3): direction, magnitude, B–V colour
// - milkyway.png   Milky Way brightness (5 isophote levels, blurred), equirectangular in RA/Dec
// - bluenoise.png  128×128 void-and-cluster blue noise, for dithering the final output
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const out = path.join(root, "public/aether");
fs.mkdirSync(out, { recursive: true });
const data = path.join(root, "node_modules/d3-celestial/data");

/* ---------------- PNG writer (8-bit grey or RGBA) ---------------- */
const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function png(w, h, channels, pixels) {
  const chunk = (type, body) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const tb = Buffer.concat([Buffer.from(type), body]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(tb));
    return Buffer.concat([len, tb, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = channels === 1 ? 0 : 6;
  const raw = Buffer.alloc((w * channels + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * channels + 1)] = 0;
    for (let i = 0; i < w * channels; i++) raw[y * (w * channels + 1) + 1 + i] = pixels[y * w * channels + i];
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ---------------- stars ---------------- */
// B–V → effective temperature (Ballesteros 2012) → linear sRGB of a blackbody (CIE 1931 fit, normalised)
function bvToTemp(bv) {
  return 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
}
function blackbodyRGB(T) {
  // Planck spectrum integrated against CIE 1931 colour matching functions (analytic fit, Wyman et al. 2013)
  const g = (x, a, m, s1, s2) => a * Math.exp(-0.5 * ((x - m) / (x < m ? s1 : s2)) ** 2);
  let X = 0, Y = 0, Z = 0;
  for (let l = 380; l <= 780; l += 5) {
    const lm = l * 1e-9;
    const B = 1 / (lm ** 5 * (Math.exp(1.4388e-2 / (lm * T)) - 1));
    const xb = g(l, 1.056, 599.8, 37.9, 31.0) + g(l, 0.362, 442.0, 16.0, 26.7) + g(l, -0.065, 501.1, 20.4, 26.2);
    const yb = g(l, 0.821, 568.8, 46.9, 40.5) + g(l, 0.286, 530.9, 16.3, 31.1);
    const zb = g(l, 1.217, 437.0, 11.8, 36.0) + g(l, 0.681, 459.0, 26.0, 13.8);
    X += B * xb; Y += B * yb; Z += B * zb;
  }
  let r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z;
  let gg = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
  let b = 0.0557 * X - 0.204 * Y + 1.057 * Z;
  const m = Math.max(r, gg, b);
  r = Math.max(r / m, 0); gg = Math.max(gg / m, 0); b = Math.max(b / m, 0);
  return [r, gg, b];
}
// octahedral unit-vector encoding → two uint16
function octEncode([x, y, z]) {
  const l1 = Math.abs(x) + Math.abs(y) + Math.abs(z);
  let u = x / l1, v = y / l1;
  if (z < 0) {
    const ou = u;
    u = (1 - Math.abs(v)) * Math.sign(ou || 1);
    v = (1 - Math.abs(ou)) * Math.sign(v || 1);
  }
  const q = (t) => Math.round((Math.min(1, Math.max(-1, t)) * 0.5 + 0.5) * 65535);
  return [q(u), q(v)];
}
{
  const feats = JSON.parse(fs.readFileSync(path.join(data, "stars.14.json"), "utf8")).features;
  const stars = feats
    .map((f) => ({ ra: f.geometry.coordinates[0], dec: f.geometry.coordinates[1], mag: +f.properties.mag, bv: parseFloat(f.properties.bv) }))
    .filter((s) => s.mag <= 10.0)
    .sort((a, b) => a.mag - b.mag);
  // 10 bytes per star: oct u16, oct u16, mag u16 ((mag+2)*1000), r,g,b u8, pad
  const buf = Buffer.alloc(8 + stars.length * 10);
  buf.write("AESTARS1", 0);
  stars.forEach((s, i) => {
    const ra = (s.ra * Math.PI) / 180;
    const de = (s.dec * Math.PI) / 180;
    // equatorial J2000: x → RA 0h, z → north celestial pole
    const dir = [Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)];
    const [u, v] = octEncode(dir);
    const rgb = blackbodyRGB(bvToTemp(Number.isFinite(s.bv) ? s.bv : 0.6));
    const o = 8 + i * 10;
    buf.writeUInt16LE(u, o);
    buf.writeUInt16LE(v, o + 2);
    buf.writeUInt16LE(Math.round((s.mag + 2) * 1000), o + 4);
    buf[o + 6] = Math.round(rgb[0] * 255);
    buf[o + 7] = Math.round(rgb[1] * 255);
    buf[o + 8] = Math.round(rgb[2] * 255);
  });
  fs.writeFileSync(path.join(out, "stars.bin"), buf);
  console.log(`stars.bin: ${stars.length} stars, ${(buf.length / 1024).toFixed(0)} KB`);
}

/* ---------------- Milky Way ---------------- */
{
  const W = 2048, H = 1024;
  const acc = new Float32Array(W * H);
  const mw = JSON.parse(fs.readFileSync(path.join(data, "mw.json"), "utf8")).features;
  const weights = { ol1: 0.12, ol2: 0.18, ol3: 0.22, ol4: 0.24, ol5: 0.24 };
  const toPx = ([lon, lat]) => [((lon + 180) / 360) * W, ((90 - lat) / 180) * H];
  for (const f of mw) {
    const wgt = weights[f.id] ?? 0.2;
    const mask = new Uint8Array(W * H);
    for (const poly of f.geometry.coordinates) {
      for (const ring of poly) {
        // unwrap longitudes so rings that cross ±180° stay continuous, then draw shifted copies
        const pts = [];
        let prev = null;
        for (const p of ring) {
          let [lon, lat] = p;
          if (prev) while (lon - prev > 180) lon -= 360;
          if (prev) while (lon - prev < -180) lon += 360;
          pts.push([lon, lat]);
          prev = lon;
        }
        // a ring that wraps all the way around the sky is an open curve on the map: close it through the
        // south pole (every such ring the same way, so even-odd filling keeps just the band between them)
        if (Math.abs(pts[pts.length - 1][0] - pts[0][0]) > 300) {
          pts.push([pts[pts.length - 1][0], -90], [pts[0][0], -90]);
        }
        for (const shift of [-360, 0, 360]) {
          const px = pts.map(([lo, la]) => toPx([lo + shift, la]));
          // even-odd scanline fill, toggling so holes subtract
          for (let y = 0; y < H; y++) {
            const yc = y + 0.5;
            const xs = [];
            for (let i = 0, j = px.length - 1; i < px.length; j = i++) {
              const [x1, y1] = px[i], [x2, y2] = px[j];
              if (y1 > yc !== y2 > yc) xs.push(x1 + ((yc - y1) / (y2 - y1)) * (x2 - x1));
            }
            xs.sort((a, b) => a - b);
            for (let k = 0; k + 1 < xs.length; k += 2) {
              const a = Math.max(0, Math.ceil(xs[k] - 0.5)), b = Math.min(W - 1, Math.floor(xs[k + 1] - 0.5));
              for (let x = a; x <= b; x++) mask[y * W + x] ^= 1;
            }
          }
        }
      }
    }
    for (let i = 0; i < W * H; i++) if (mask[i]) acc[i] += wgt;
  }
  // separable gaussian blur (σ ≈ 4 px, wraps in longitude)
  const blur = (src, sigma) => {
    const r = Math.ceil(sigma * 3);
    const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-0.5 * ((i - r) / sigma) ** 2));
    const ks = k.reduce((a, b) => a + b, 0);
    const tmp = new Float32Array(W * H), dst = new Float32Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let s = 0;
        for (let i = -r; i <= r; i++) s += src[y * W + ((x + i + W) % W)] * k[i + r];
        tmp[y * W + x] = s / ks;
      }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let s = 0;
        for (let i = -r; i <= r; i++) s += tmp[Math.min(H - 1, Math.max(0, y + i)) * W + x] * k[i + r];
        dst[y * W + x] = s / ks;
      }
    return dst;
  };
  const b = blur(acc, 4);
  const maxv = b.reduce((a, v) => Math.max(a, v), 0) || 1;
  const px = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) px[i] = Math.round(Math.pow(b[i] / maxv, 0.8) * 255);
  fs.writeFileSync(path.join(out, "milkyway.png"), png(W, H, 1, px));
  console.log("milkyway.png written");
}

/* ---------------- blue noise (void and cluster, Ulichney 1993) ---------------- */
{
  const N = 128, NN = N * N, sigma = 1.9;
  const r = 7;
  const kern = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) kern.push([dx, dy, Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma))]);
  const energy = new Float64Array(NN);
  const bits = new Uint8Array(NN);
  const splat = (i, s) => {
    const x = i % N, y = (i / N) | 0;
    for (const [dx, dy, w] of kern) energy[((y + dy + N) % N) * N + ((x + dx + N) % N)] += s * w;
  };
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  // initial binary pattern: 10% random points
  const init = Math.floor(NN * 0.1);
  for (let n = 0; n < init; ) {
    const i = Math.floor(rnd() * NN);
    if (!bits[i]) { bits[i] = 1; splat(i, 1); n++; }
  }
  const tightest = () => { let b = -1, v = -Infinity; for (let i = 0; i < NN; i++) if (bits[i] && energy[i] > v) { v = energy[i]; b = i; } return b; };
  const voidest = () => { let b = -1, v = Infinity; for (let i = 0; i < NN; i++) if (!bits[i] && energy[i] < v) { v = energy[i]; b = i; } return b; };
  // relax the initial pattern
  for (let it = 0; it < NN; it++) {
    const t = tightest(); bits[t] = 0; splat(t, -1);
    const v = voidest(); if (v === t) { bits[t] = 1; splat(t, 1); break; }
    bits[v] = 1; splat(v, 1);
  }
  const rank = new Int32Array(NN).fill(-1);
  const proto = bits.slice(); const protoE = energy.slice();
  let ones = init;
  // phase 1: remove tightest clusters
  for (let k = ones - 1; k >= 0; k--) { const t = tightest(); bits[t] = 0; splat(t, -1); rank[t] = k; }
  bits.set(proto); energy.set(protoE);
  // phase 2 + 3: fill voids
  for (let k = ones; k < NN; k++) { const v = voidest(); bits[v] = 1; splat(v, 1); rank[v] = k; }
  const px = new Uint8Array(NN);
  for (let i = 0; i < NN; i++) px[i] = Math.floor((rank[i] / NN) * 256);
  fs.writeFileSync(path.join(out, "bluenoise.png"), png(N, N, 1, px));
  console.log("bluenoise.png written");
}

/* ---------------- MSDF atlases (msdf-bmfont-xml, Inter from @fontsource/inter, OFL) ---------------- */
{
  const { execFileSync } = await import("node:child_process");
  const os = await import("node:os");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "msdf-"));
  const files = path.join(root, "node_modules/@fontsource/inter/files");
  const cli = path.join(root, "node_modules/msdf-bmfont-xml/cli.js");
  const msdfOut = path.join(out, "msdf");
  fs.mkdirSync(msdfOut, { recursive: true });
  const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");
  const jobs = [
    { name: "inter-300", font: "inter-latin-300-normal.woff", chars: ascii + "’‘“”·–—…", size: "2048,2048" },
    { name: "inter-500", font: "inter-latin-500-normal.woff", chars: ascii + "·", size: "1024,1024" },
    { name: "inter-300-greek", font: "inter-greek-300-normal.woff", chars: "Λ", size: "256,256" },
  ];
  for (const j of jobs) {
    fs.copyFileSync(path.join(files, j.font), path.join(tmp, j.font));
    fs.writeFileSync(path.join(tmp, j.name + ".txt"), j.chars);
    execFileSync("node", [cli, "-f", "json", "-s", "72", "-r", "18", "-m", j.size, "-t", "msdf", "--smart-size", "--pot", "-i", j.name + ".txt", "-o", j.name, j.font], { cwd: tmp, stdio: "ignore" });
    fs.copyFileSync(path.join(tmp, j.name + ".png"), path.join(msdfOut, j.name + ".png"));
    const json = JSON.parse(fs.readFileSync(path.join(tmp, j.font.replace(".woff", ".json")), "utf8"));
    // keep only what the renderer needs
    const slim = { common: json.common, distanceRange: json.distanceField.distanceRange, size: json.info.size, chars: json.chars.map((c) => [c.id, c.x, c.y, c.width, c.height, c.xoffset, c.yoffset, c.xadvance]) };
    fs.writeFileSync(path.join(msdfOut, j.name + ".json"), JSON.stringify(slim));
  }
  console.log("msdf atlases written");
}
