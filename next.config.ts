import type { NextConfig } from "next";

// Static export: `npm run build` writes a fully static site to ./out,
// which can be hosted on GitHub Pages, Netlify, Vercel, Cloudflare Pages, etc.
// On GitHub Pages the workflow passes BASE_PATH ("" for a custom domain, "/my-website" for a
// project page) and SITE_URL, both read from the repository's Pages settings.
const basePath = process.env.BASE_PATH || "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_SITE_URL: process.env.SITE_URL || "https://kushalyadav.me",
  },
  images: { unoptimized: true },
  reactStrictMode: true,
  trailingSlash: false,
  // don't write tooling files (AGENTS.md) into the repo on `next dev`
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
