import type { NextConfig } from "next";

// Static export: `npm run build` writes a fully static site to ./out,
// which can be hosted on GitHub Pages, Netlify, Vercel, Cloudflare Pages, etc.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  reactStrictMode: true,
  trailingSlash: false,
  // don't write tooling files (AGENTS.md) into the repo on `next dev`
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
