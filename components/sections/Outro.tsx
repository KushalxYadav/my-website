"use client";

import { motion } from "framer-motion";
import { GlassCard, Headline, Pill, Reveal } from "@/components/ui/primitives";
import { SITE } from "@/lib/content";
import { Logo } from "./Nav";

export function About() {
  return (
    <section id="about" aria-labelledby="about-title" className="relative pb-28 pt-40 md:pb-40 md:pt-56">
      {/* the fade back up from black */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[60vh] bg-gradient-to-b from-black via-black/70 to-transparent" />
      <div className="relative mx-auto max-w-7xl px-5 md:px-8">
        <Reveal>
          <Pill>about</Pill>
        </Reveal>
        <div className="copy-shade mt-6 grid grid-cols-1 gap-10 lg:grid-cols-[1.2fr_1fr] lg:items-end lg:gap-20">
          <Headline
            id="about-title"
            parts={["I like knowing", { em: "why" }, "it works."]}
            className="text-balance text-[clamp(2.4rem,5.6vw,4.8rem)] font-medium leading-[1] tracking-[-0.045em] text-white"
          />
          <Reveal delay={0.15}>
            <p className="max-w-xl text-[1.05rem] leading-relaxed text-muted">
              I study data science at SASTech. My favorite part of design is when a small visual decision turns into
              a programming problem. For the black hole on this page, I had to find out exactly where your browser
              puts each letter so I could pull it apart.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

export function Contact() {
  return (
    <section id="contact" aria-labelledby="contact-title" className="relative pb-24 md:pb-32">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-4 px-5 md:grid-cols-2 md:gap-5 md:px-8">
        <Reveal className="h-full">
          <GlassCard className="relative flex h-full min-h-[340px] flex-col justify-between overflow-hidden p-8 md:p-10">
            <span
              aria-hidden
              className="pointer-events-none absolute -bottom-24 -right-6 select-none font-serif text-[22rem] italic leading-none text-white/[0.035] md:text-[26rem]"
            >
              »
            </span>
            <Logo size={52} />
            <p className="relative max-w-sm text-[1.35rem] font-medium leading-snug tracking-[-0.02em] text-fg md:text-[1.55rem]">
              I’d love to see what you’re working on, especially the part you’re still figuring out.
            </p>
          </GlassCard>
        </Reveal>

        <Reveal delay={0.1} className="h-full">
          <motion.div
            className="relative flex h-full min-h-[340px] flex-col justify-between overflow-hidden rounded-[20px] bg-[#3B82F6] p-8 shadow-[0_40px_120px_-40px_rgba(59,130,246,0.8),inset_0_1px_0_rgba(255,255,255,0.25)] md:p-10"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_70%_at_85%_0%,rgba(125,200,255,0.55),transparent_60%),radial-gradient(60%_60%_at_0%_100%,rgba(99,102,241,0.45),transparent_70%)]"
            />
            <Headline
              id="contact-title"
              parts={["What’s on", { em: "your desk?" }]}
              className="relative text-balance text-[clamp(2.2rem,4.6vw,3.8rem)] font-medium leading-[1] tracking-[-0.045em] text-white"
            />
            <div className="relative mt-10 flex flex-wrap gap-3">
              <a href={`mailto:${SITE.email}`} className="btn btn-dark">
                Email me <span aria-hidden>→</span>
              </a>
              <a
                href={SITE.github}
                target="_blank"
                rel="noopener noreferrer"
                className="btn border border-white/40 text-white hover:border-white hover:shadow-[0_0_30px_-6px_rgba(255,255,255,0.6)]"
              >
                GitHub <span aria-hidden>↗</span>
              </a>
            </div>
          </motion.div>
        </Reveal>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="relative border-t border-white/[0.06]">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-10 md:flex-row md:items-center md:justify-between md:px-8">
        <p className="flex items-center gap-2 font-mono text-[0.72rem] text-muted">
          <span className="dot dot-pulse" aria-hidden />
          currently: ΛETHER OS · next: fixing the NCM tokenizer
        </p>
        <ul className="flex gap-6 text-[0.88rem] text-muted">
          <li>
            <a className="transition-colors hover:text-blue-bright" href={SITE.github} target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
          </li>
          <li>
            <a className="transition-colors hover:text-blue-bright" href={SITE.instagram} target="_blank" rel="noopener noreferrer">
              Instagram
            </a>
          </li>
          <li>
            <a className="transition-colors hover:text-blue-bright" href={`mailto:${SITE.email}`}>
              Email
            </a>
          </li>
        </ul>
        <p className="font-mono text-[0.7rem] text-dim">© 2026 Kushal Yadav · design & code by me</p>
      </div>
    </footer>
  );
}
