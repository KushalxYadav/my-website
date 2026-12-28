import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "@fontsource-variable/inter/index.css";
import "./globals.css";
import { asset, SITE } from "@/lib/content";

const title = "Kushal Yadav — Designer & Developer";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url + "/"),
  title,
  description: SITE.description,
  authors: [{ name: SITE.name, url: SITE.url }],
  creator: SITE.name,
  keywords: [
    "Kushal Yadav",
    "data science",
    "SASTech",
    "NCM-Mini",
    "Next-Concept Modeling",
    "PyTorch",
    "ΛETHER OS",
    "Wayland compositor",
    "Rust",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: SITE.url,
    siteName: SITE.name,
    title,
    description: SITE.description,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Kushal Yadav, designer and developer. A hiker looks up at a black hole above the mountains." }],
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description: SITE.description,
    images: ["/og.png"],
  },
  icons: { icon: asset("/icon.svg") },
};

export const viewport: Viewport = {
  themeColor: "#f8f7f2",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        {/* Marks JS as available before paint, so no-JS visitors never get hidden content. */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
        <noscript>
          <style>{`[style*="opacity:0"],[style*="opacity: 0"]{opacity:1!important;transform:none!important;filter:none!important}[style*="visibility:hidden"]{visibility:visible!important}.js-only{display:none!important}#aether,#transition{height:auto!important}#transition{display:none}.aether-stage{position:relative!important;height:auto!important}.ae-caps-wrap{position:relative!important;display:flex!important;flex-direction:column;gap:3rem;padding:6rem 1.5rem}.ae-finale{position:relative!important;inset:auto!important;padding:4rem 1.5rem 8rem}.ae-cap{position:static!important;opacity:1!important;filter:none!important;transform:none!important;visibility:visible!important}`}</style>
        </noscript>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Person",
              name: SITE.name,
              url: SITE.url,
              jobTitle: "Data Science student",
              affiliation: "SASTech",
              sameAs: [SITE.github, SITE.instagram],
            }),
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
