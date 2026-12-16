// @ts-nocheck — TSL node graph (see blackhole.ts)
// MSDF captions: positions come from the real DOM text (browser shaping, kerning, letter-spacing),
// glyphs are drawn from multi-channel signed distance fields so they stay razor sharp at any size,
// and the focus pull widens the SDF edge (blur → sharp) without ever leaving the GPU.
import * as THREE from "three/webgpu";
import { texture, uniform, attribute, uv, vec3, vec4, float, max, min, smoothstep, exp, mix, clamp } from "three/tsl";

export type Atlas = {
  tex: THREE.Texture;
  size: number;
  base: number;
  range: number;
  scaleW: number;
  scaleH: number;
  chars: Map<number, [number, number, number, number, number, number, number]>; // x, y, w, h, xoff, yoff, xadv
};

export async function loadAtlas(base: string, name: string): Promise<Atlas> {
  const [json, tex] = await Promise.all([
    fetch(`${base}/aether/msdf/${name}.json`).then((r) => r.json()),
    new THREE.TextureLoader().loadAsync(`${base}/aether/msdf/${name}.png`),
  ]);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.flipY = false;
  const chars = new Map();
  for (const c of json.chars) chars.set(c[0], c.slice(1));
  return { tex, size: json.size, base: json.common.base, range: json.distanceRange, scaleW: json.common.scaleW, scaleH: json.common.scaleH, chars };
}

export type Fonts = { light: Atlas; medium: Atlas; greek: Atlas };

export type Glyph = {
  atlas: Atlas;
  x: number; // css px, stage space
  y: number;
  w: number;
  h: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  pxPerUnit: number; // css px per atlas px
  color: [number, number, number]; // display sRGB 0..1
  index: number;
  cx: number;
  cy: number;
  char: string;
  fontCss: string;
  baseline: number;
  left: number;
  fontSize: number;
  letterSpacing: string;
  upper: boolean;
};

const INTER_ASC = 0.96875;
const INTER_DESC = 0.2421875;

function cssColor(c: string): [number, number, number] {
  const m = c.match(/[\d.]+/g)?.map(Number) ?? [239, 242, 255];
  return [m[0] / 255, m[1] / 255, m[2] / 255];
}

/** Read every visible character of [data-w] words inside root, positioned relative to the stage. */
export function layoutFromDOM(root: HTMLElement, stage: HTMLElement, fonts: Fonts): Glyph[] {
  const sr = stage.getBoundingClientRect();
  const out: Glyph[] = [];
  const range = document.createRange();
  let index = 0;
  root.querySelectorAll<HTMLElement>("[data-w]").forEach((w) => {
    const cs = getComputedStyle(w);
    const fs = parseFloat(cs.fontSize);
    const weight = parseInt(cs.fontWeight, 10) || 300;
    const upper = cs.textTransform === "uppercase";
    const color = cssColor(cs.color);
    const node = w.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE) return;
    const text = node.textContent ?? "";
    for (let i = 0; i < text.length; i++) {
      let ch = text[i];
      if (ch === " ") continue;
      if (upper) ch = ch.toUpperCase();
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      const code = ch.codePointAt(0)!;
      let atlas = weight >= 450 ? fonts.medium : fonts.light;
      if (!atlas.chars.has(code)) atlas = fonts.greek.chars.has(code) ? fonts.greek : atlas;
      const g = atlas.chars.get(code);
      if (!g) continue;
      const k = fs / atlas.size;
      const baseline = r.top - sr.top + (r.height - (INTER_ASC + INTER_DESC) * fs) / 2 + INTER_ASC * fs;
      const left = r.left - sr.left;
      const [ax, ay, aw, ah, xo, yo] = g;
      const x = left + xo * k;
      const y = baseline + (yo - atlas.base) * k;
      out.push({
        atlas, x, y, w: aw * k, h: ah * k,
        u0: ax / atlas.scaleW, v0: ay / atlas.scaleH, u1: (ax + aw) / atlas.scaleW, v1: (ay + ah) / atlas.scaleH,
        pxPerUnit: k, color, index: index++, cx: x + (aw * k) / 2, cy: y + (ah * k) / 2, char: ch,
        fontCss: `${cs.fontStyle} ${weight} ${cs.fontSize} "Inter Variable", Inter, sans-serif`,
        baseline, left, fontSize: fs, letterSpacing: cs.letterSpacing, upper,
      });
    }
  });
  return out;
}

/** One caption's MSDF meshes (one per atlas page) with uniforms for light, blur, dissolve and glint. */
export function buildTextMeshes(glyphs: Glyph[], delays: Float32Array, opts: { dpr: number; glintSpan?: [number, number] }) {
  const light = uniform(0);
  const blur = uniform(0); // device px
  const tau = uniform(0);
  const glint = uniform(-1);
  const dpr = uniform(opts.dpr);
  const meshes: THREE.Mesh[] = [];
  const byAtlas = new Map<Atlas, Glyph[]>();
  glyphs.forEach((g) => byAtlas.set(g.atlas, [...(byAtlas.get(g.atlas) ?? []), g]));
  for (const [atlas, list] of byAtlas) {
    const n = list.length;
    const pos = new Float32Array(n * 4 * 3);
    const uvs = new Float32Array(n * 4 * 2);
    const col = new Float32Array(n * 4 * 3);
    const del = new Float32Array(n * 4);
    const ppu = new Float32Array(n * 4);
    const gx = new Float32Array(n * 4);
    const idx = new Uint32Array(n * 6);
    list.forEach((g, i) => {
      const corners = [[g.x, g.y, g.u0, g.v0], [g.x + g.w, g.y, g.u1, g.v0], [g.x + g.w, g.y + g.h, g.u1, g.v1], [g.x, g.y + g.h, g.u0, g.v1]];
      corners.forEach(([x, y, u, v], c) => {
        const o = i * 4 + c;
        pos.set([x, -y, 0], o * 3);
        uvs.set([u, v], o * 2);
        col.set(g.color, o * 3);
        del[o] = delays[g.index] ?? 0;
        ppu[o] = g.pxPerUnit;
        const span = opts.glintSpan ?? [0, 1];
        gx[o] = (x - span[0]) / Math.max(1, span[1] - span[0]);
      });
      idx.set([i * 4, i * 4 + 2, i * 4 + 1, i * 4, i * 4 + 3, i * 4 + 2], i * 6);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aDelay", new THREE.BufferAttribute(del, 1));
    geo.setAttribute("aPpu", new THREE.BufferAttribute(ppu, 1));
    geo.setAttribute("aGx", new THREE.BufferAttribute(gx, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));

    const m = new THREE.MeshBasicNodeMaterial();
    m.transparent = true;
    m.depthTest = false;
    m.depthWrite = false;
    m.toneMapped = false;
    const s = texture(atlas.tex, uv());
    const sd = max(min(s.r, s.g), min(max(s.r, s.g), s.b));
    // screen px per SDF unit: distance range (atlas px) × device px per atlas px
    const pxRange = float(atlas.range).mul(attribute("aPpu", "float")).mul(dpr);
    const w = clamp(max(blur, 0.5).div(pxRange), 0, 0.49);
    const cov = smoothstep(float(0.5).sub(w), float(0.5).add(w), sd);
    // per glyph: visible until its particles leave (same τ formula as the particles)
    const t = tau.mul(1.75).sub(attribute("aDelay", "float"));
    const vis = float(1).sub(smoothstep(0, 0.015, t));
    // one glint, a soft band sweeping across the wordmark
    const gl = exp(attribute("aGx", "float").sub(glint).div(0.07).pow(2).negate());
    // while the glint passes, the letters dip a touch so a pure-white band reads against them
    const passing = smoothstep(-0.25, 0.0, glint).mul(float(1).sub(smoothstep(1.0, 1.25, glint)));
    const base = attribute("aColor", "vec3").mul(float(1).sub(passing.mul(0.22)));
    const color = mix(base, vec3(1, 1, 1), gl.mul(passing));
    m.colorNode = color;
    m.opacityNode = cov.mul(light).mul(vis);
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    meshes.push(mesh);
  }
  return { meshes, light, blur, tau, glint, dpr };
}

/**
 * Rasterise the same glyphs at 2× device resolution and turn each filled sample into a particle.
 * Glyph order towards the hole decides when each letter breaks.
 */
export function sampleParticles(
  glyphs: Glyph[],
  opts: { target: number; towards: [number, number]; seed: number; restColor: (rgb: [number, number, number]) => [number, number, number] },
) {
  const dpr = Math.max(2, (window.devicePixelRatio || 1) * 2) / 1; // 2× the display resolution
  if (!glyphs.length) return null;
  const minX = Math.min(...glyphs.map((g) => g.x)) - 4;
  const minY = Math.min(...glyphs.map((g) => g.y)) - 4;
  const maxX = Math.max(...glyphs.map((g) => g.x + g.w)) + 4;
  const maxY = Math.max(...glyphs.map((g) => g.y + g.h)) + 4;
  const cw = Math.ceil((maxX - minX) * dpr), ch = Math.ceil((maxY - minY) * dpr);
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.scale(dpr, dpr);
  // each glyph in its own grey level so samples know their glyph (≤ 254 glyphs per caption)
  glyphs.forEach((g, i) => {
    ctx.font = g.fontCss;
    ctx.fillStyle = `rgb(${(i % 254) + 1},0,0)`;
    ctx.fillText(g.char, g.left - minX, g.baseline - minY);
  });
  const img = ctx.getImageData(0, 0, cw, ch).data;
  let filled = 0;
  for (let i = 3; i < img.length; i += 4) if (img[i] > 8) filled++;
  const step = Math.max(1, Math.round(Math.sqrt(filled / opts.target)));

  // per-glyph delay: the edge nearest the hole breaks first, letter by letter
  let seed = opts.seed >>> 0;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  let dx = opts.towards[0] - cx, dy = opts.towards[1] - cy;
  const dl = Math.hypot(dx, dy) || 1;
  dx /= dl; dy /= dl;
  const proj = glyphs.map((g) => g.cx * dx + g.cy * dy);
  const pmin = Math.min(...proj), pmax = Math.max(...proj);
  const glyphDelay = new Float32Array(glyphs.length);
  glyphs.forEach((g, i) => (glyphDelay[i] = (1 - (proj[i] - pmin) / Math.max(1, pmax - pmin)) * 0.6 + rand() * 0.06));

  const rest: number[] = [], cov: number[] = [], col: number[] = [], sd: number[] = [], del: number[] = [];
  for (let y = 0; y < ch; y += step) {
    for (let x = 0; x < cw; x += step) {
      let a = 0, gsum = 0, n = 0;
      for (let yy = y; yy < Math.min(ch, y + step); yy++)
        for (let xx = x; xx < Math.min(cw, x + step); xx++) {
          const o = (yy * cw + xx) * 4;
          a += img[o + 3];
          // only an opaque pixel's red is the exact glyph id: anti-aliased edges round to a neighbour's id
          if (img[o + 3] >= 250) gsum = img[o];
          n++;
        }
      const c = a / (n * 255);
      if (c < 0.04) continue;
      const px = minX + (x + step / 2) / dpr, py = minY + (y + step / 2) / dpr;
      const gi = gsum ? Math.max(0, Math.min(glyphs.length - 1, gsum - 1)) : nearestGlyph(glyphs, px, py);
      rest.push(px, py);
      cov.push(c);
      col.push(...opts.restColor(glyphs[gi].color));
      sd.push(rand(), rand(), rand());
      del.push(glyphDelay[gi] + rand() * 0.035);
    }
  }
  return {
    rest: new Float32Array(rest),
    cov: new Float32Array(cov),
    col: new Float32Array(col),
    seed: new Float32Array(sd),
    delay: new Float32Array(del),
    count: cov.length,
    spacing: step / dpr, // css px between particles
    glyphDelay,
  };
}
export type ParticleData = NonNullable<ReturnType<typeof sampleParticles>>;

/** The glyph whose box is nearest to a point (edge pixels: their colour-coded id is not exact). */
function nearestGlyph(glyphs: Glyph[], x: number, y: number) {
  let best = 0, bd = Infinity;
  glyphs.forEach((g, i) => {
    const dx = Math.max(g.x - x, 0, x - (g.x + g.w));
    const dy = Math.max(g.y - y, 0, y - (g.y + g.h));
    const d = dx * dx + dy * dy + 1e-3 * ((g.cx - x) ** 2 + (g.cy - y) ** 2);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}
