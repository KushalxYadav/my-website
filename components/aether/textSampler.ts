import { textHdr } from "./aces";

export type ParticleSamples = {
  rest: Float32Array; // css px in the stage (x, y down)
  cov: Float32Array;
  col: Float32Array; // HDR rest colour (already includes coverage)
  seed: Float32Array;
  delay: Float32Array;
  count: number;
  size: number; // css px per particle
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Draw the caption exactly as the DOM laid it out (word by word, same font, same metrics),
 * then turn every filled pixel into a particle at that same pixel.
 * `towards` is the hole's position in stage px: the edge closest to it breaks first.
 */
export function sampleText(
  root: HTMLElement,
  stage: HTMLElement,
  opts: { maxParticles: number; towards: [number, number]; seed: number },
): ParticleSamples {
  // at least 2× supersampling so a caption yields 15k–40k particles even on 1× screens
  const dpr = Math.max(2, Math.min(window.devicePixelRatio || 1, 3));
  const sr = stage.getBoundingClientRect();
  const words = Array.from(root.querySelectorAll<HTMLElement>("[data-w]"));
  const rr = root.getBoundingClientRect();
  const pad = 4;
  const bx = rr.left - sr.left - pad;
  const by = rr.top - sr.top - pad;
  const cw = Math.ceil((rr.width + pad * 2) * dpr);
  const ch = Math.ceil((rr.height + pad * 2) * dpr);
  const empty: ParticleSamples = { rest: new Float32Array(0), cov: new Float32Array(0), col: new Float32Array(0), seed: new Float32Array(0), delay: new Float32Array(0), count: 0, size: 1 };
  if (cw < 2 || ch < 2 || words.length === 0) return empty;

  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return empty;
  ctx.scale(dpr, dpr);
  ctx.fillStyle = "#fff";

  const letterIds: { x0: number; x1: number; y0: number; y1: number; id: number; color: string }[] = [];
  let letterCounter = 0;
  for (const w of words) {
    const cs = getComputedStyle(w);
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const c2 = ctx as CanvasRenderingContext2D & { letterSpacing?: string; fontVariantCaps?: string; fontKerning?: string };
    if ("letterSpacing" in c2) c2.letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
    if ("fontVariantCaps" in c2) c2.fontVariantCaps = cs.fontVariantCaps === "all-small-caps" ? "all-small-caps" : "normal";
    c2.fontKerning = "normal";
    let text = w.textContent ?? "";
    if (cs.textTransform === "uppercase") text = text.toUpperCase();
    const r = w.getBoundingClientRect();
    const m = ctx.measureText(text);
    const ascent = m.fontBoundingBoxAscent ?? parseFloat(cs.fontSize) * 0.93;
    const descent = m.fontBoundingBoxDescent ?? parseFloat(cs.fontSize) * 0.24;
    // inline box height = ascent + descent; centre it in the span's rect
    const baseline = r.top - rr.top + pad + (r.height - (ascent + descent)) / 2 + ascent;
    const x = r.left - rr.left + pad;
    ctx.fillText(text, x, baseline);
    // approximate letter cells so the text breaks letter by letter
    const n = Math.max(1, text.length);
    for (let k = 0; k < n; k++) {
      letterIds.push({ x0: x + (r.width * k) / n, x1: x + (r.width * (k + 1)) / n, y0: r.top - rr.top + pad, y1: r.bottom - rr.top + pad, id: letterCounter++, color: cs.color });
    }
  }

  const img = ctx.getImageData(0, 0, cw, ch).data;
  let filled = 0;
  for (let i = 3; i < img.length; i += 4) if (img[i] > 12) filled++;
  const step = Math.max(1, Math.ceil(Math.sqrt(filled / opts.maxParticles)));

  const pts: number[] = [];
  const cov: number[] = [];
  for (let y = 0; y < ch; y += step) {
    for (let x = 0; x < cw; x += step) {
      let a = 0;
      let n = 0;
      for (let yy = y; yy < Math.min(ch, y + step); yy++)
        for (let xx = x; xx < Math.min(cw, x + step); xx++) {
          a += img[(yy * cw + xx) * 4 + 3];
          n++;
        }
      const c = a / (n * 255);
      if (c > 0.03) {
        pts.push((x + step / 2) / dpr, (y + step / 2) / dpr);
        cov.push(c);
      }
    }
  }
  const count = cov.length;
  const rand = rng(opts.seed);
  const rest = new Float32Array(count * 2);
  const seed = new Float32Array(count * 3);
  const delay = new Float32Array(count);

  // direction towards the hole, in local px
  const cx = rr.width / 2 + pad;
  const cy = rr.height / 2 + pad;
  let dx = opts.towards[0] - (bx + cx);
  let dy = opts.towards[1] - (by + cy);
  const dl = Math.hypot(dx, dy) || 1;
  dx /= dl;
  dy /= dl;
  let pmin = Infinity;
  let pmax = -Infinity;
  for (let i = 0; i < count; i++) {
    const p = pts[i * 2] * dx + pts[i * 2 + 1] * dy;
    pmin = Math.min(pmin, p);
    pmax = Math.max(pmax, p);
  }
  const letterJitter = new Map<number, number>();
  const col = new Float32Array(count * 3);
  const fallbackColor = getComputedStyle(words[0]).color;
  for (let i = 0; i < count; i++) {
    const lx = pts[i * 2];
    const ly = pts[i * 2 + 1];
    rest[i * 2] = bx + lx;
    rest[i * 2 + 1] = by + ly;
    seed[i * 3] = rand();
    seed[i * 3 + 1] = rand();
    seed[i * 3 + 2] = rand();
    const p = (lx * dx + ly * dy - pmin) / Math.max(1e-3, pmax - pmin); // 1 = nearest the hole
    const cell = letterIds.find((l) => lx >= l.x0 && lx < l.x1 && ly >= l.y0 && ly <= l.y1);
    const h = textHdr(cell ? cell.color : fallbackColor, cov[i]);
    col.set(h, i * 3);
    let lj = 0;
    if (cell) {
      if (!letterJitter.has(cell.id)) letterJitter.set(cell.id, rand());
      lj = letterJitter.get(cell.id)!;
    }
    delay[i] = (1 - p) * 0.58 + lj * 0.1 + rand() * 0.05;
  }
  return { rest, cov: new Float32Array(cov), col, seed, delay, count, size: step / dpr };
}
