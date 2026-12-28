# kushalyadav.me

Personal portfolio of Kushal Yadav. Next.js (App Router, static export) · Tailwind v4 · Framer Motion · GSAP ScrollTrigger · Lenis · Three.js with custom GLSL.

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # static site in ./out
```

## Where to edit

The introduction, project covers, and bio are in `components/sections/Hero.tsx`, `SelectedWork.tsx`, and `Outro.tsx`. The illustrations live in `public/prints/`, with layout and colors in `app/portfolio.css`. Shared data lives in `lib/content.ts`.

- `LINKS`: NCM repo/write-up and ΛETHER repo/case study. While a link is `null` its button stays hidden.
- `LEVEL_LOSS`: the per-level loss numbers for the isometric chart. These are **illustrative placeholders**: paste your real values and set `illustrative: false` to remove the "illustrative values" badge.
- `CODEBOOK`, `STACK`, `AETHER_STEPS`, `SITE`.

The NCM-Mini training log is also an illustrative replay (labelled as such on the card); its curve lives in `components/sections/TrainingCard.tsx` (`makeRow`).

## Layout

| Path | What |
| --- | --- |
| `components/bg/` | Fixed light-strand background (Three.js line strands, glow ribbons, particles; one shared GLSL field in `glsl.ts`) |
| `components/sections/` | Nav, Hero, SelectedWork, NCM training card, illustrated chapter transitions, About/Contact/Footer |
| `components/ncm/` | NCM-Mini section: tokenizer, race, benchmark, stats, isometric chart, codebook meter |
| `components/aether/` | ΛETHER section (see below) |
| `public/fallback/` | Static frame for the background strands on low-end devices / without WebGL (add `?lowgpu` to the URL to preview) |
| `public/aether/` | ΛETHER assets: star catalogue, Milky Way, blue noise, MSDF font atlases, the 4K fallback still |
| `public/og.png` | Social preview image |

## ΛETHER OS section

A pinned, scroll-scrubbed fall into a Schwarzschild black hole, rendered with three's `WebGPURenderer` (TSL shaders, automatic WebGL2 fallback).

| File | What |
| --- | --- |
| `config.ts` | **Every tuning value** (`CONFIG.speed.stepLength`, `scrub`, `maxStepsPerSecond`, `holdRatio`, camera, disk, stars, render, particles…) |
| `geodesics.ts` (+ `.worker.ts`) | RK4-integrated null geodesics, tabulated once per impact parameter (built in a worker at load) |
| `blackhole.ts` | The full-screen shader: lensed thin disk (FBM grooves, Keplerian shear, Doppler + gravitational shift), photon rings, lensed stars and Milky Way |
| `stars.ts` | Hipparcos star catalogue (real positions, magnitudes, B–V colours) in a cube-face grid |
| `engine.ts` | Renderer, progressive accumulation (jittered samples while idle), bloom (`bloom.ts`), AgX/ACES tone mapping, blue-noise dither |
| `text.ts`, `particles.ts`, `scene.ts` | MSDF captions laid over the real HTML text, and the text→particle dissolve into the disk (a pure function of scroll, so it reverses exactly) |
| `timeline.ts`, `scroll.ts` | Step zones (appear / hold / dissolve), camera path, and the scroll governor (velocity clamp, snap to HOLD, one step per arrow / Page key) |
| `AetherSection.tsx` | The section: live / reduced-motion / static modes, preloader, captions, step indicator |

**`/aether-test`** shows the section on its own with a lil-gui panel (`?nogui` hides it; "copy CONFIG as JSON" exports your tuning). Any value can be set from the URL, e.g. `?speed.scrub=1.5&disk.octaves=6`. `?webgl` forces the WebGL2 backend and `?lowgpu` shows the static fallback.

Fallbacks: `prefers-reduced-motion` gets one still frame with plain fades; devices without WebGPU/WebGL2 (or weak ones) get `public/aether/still-4k.webp` plus normal text. To regenerate that still from the same shader (256 samples per pixel), open `/aether-test?still&w=3840&h=2160&spp=256&P=1.45` in a 3840×2160 window and save `window.__still` (a PNG data URL) as WebP.

`node scripts/build-aether-assets.mjs` rebuilds `public/aether/` (stars, Milky Way, blue noise, MSDF atlases) from the dev dependencies.

## Deploying

`.github/workflows/deploy.yml` builds the site and publishes it to GitHub Pages on every push to `main` (or by hand from the Actions tab).

One-time setup: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

The workflow reads the Pages URL from the repository settings, so the same build works on a custom domain (set it under Settings → Pages → Custom domain) and on `kushalxyadav.github.io/my-website/`. To reproduce a sub-path build locally:

```bash
BASE_PATH=/my-website SITE_URL=https://kushalxyadav.github.io/my-website npm run build
```

`out/` is a plain static site, so it can also go on Vercel, Netlify or Cloudflare Pages unchanged.
