# kushalyadav.me

Personal portfolio of Kushal Yadav. Next.js (App Router, static export) · Tailwind v4 · Framer Motion · GSAP ScrollTrigger · Lenis · Three.js with custom GLSL.

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # static site in ./out
```

## Where to edit

Everything you'll want to change lives in `lib/content.ts`:

- `LINKS`: NCM repo/write-up and ΛETHER repo/case study. While a link is `null` its button shows as disabled ("coming soon").
- `LEVEL_LOSS`: the per-level loss numbers for the isometric chart. These are **illustrative placeholders**: paste your real values and set `illustrative: false` to remove the "illustrative values" badge.
- `CODEBOOK`, `STACK`, `AETHER_STEPS`, `SITE`.

The hero training log is also an illustrative replay (labelled as such on the card); its curve lives in `components/sections/TrainingCard.tsx` (`makeRow`).

## Layout

| Path | What |
| --- | --- |
| `components/bg/` | Fixed light-strand background (Three.js line strands, glow ribbons, particles; one shared GLSL field in `glsl.ts`) |
| `components/sections/` | Nav, Hero (+ training card), stack strip, blue→black transition, About/Contact/Footer |
| `components/ncm/` | NCM-Mini section: tokenizer, race, benchmark, stats, isometric chart, codebook meter |
| `components/aether/` | ΛETHER scene: ray-marched Schwarzschild black hole (`shaders.ts`), text→particle sampler, engine + post chain (`engine.ts`), timeline (`timeline.ts`), tuning knobs (`config.ts`). Isolated preview at `/aether-test` (`?debug` shows fps/steps/particles, `?q=0…4` forces a quality level, `?lowgpu` shows the still fallback) |
| `public/fallback/` | Static frames used on low-end devices / without WebGL (add `?lowgpu` to the URL to preview) |
| `public/og.png` | Social preview image |

## Deploying

`.github/workflows/deploy.yml` builds the site and publishes it to GitHub Pages on every push to `main` (or by hand from the Actions tab).

One-time setup: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

The workflow reads the Pages URL from the repository settings, so the same build works on a custom domain (set it under Settings → Pages → Custom domain) and on `kushalxyadav.github.io/my-website/`. To reproduce a sub-path build locally:

```bash
BASE_PATH=/my-website SITE_URL=https://kushalxyadav.github.io/my-website npm run build
```

`out/` is a plain static site, so it can also go on Vercel, Netlify or Cloudflare Pages unchanged.
