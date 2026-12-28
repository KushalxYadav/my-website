"use client";

import { motion } from "framer-motion";
import { Headline, Pill } from "@/components/ui/primitives";
import { SITE } from "@/lib/content";
import TrainingCard from "./TrainingCard";

const ease = [0.16, 1, 0.3, 1] as const;

export default function Hero() {
  return (
    <section id="top" aria-labelledby="hero-title" className="relative flex min-h-[100svh] items-center overflow-x-clip pt-[calc(var(--nav-h)+2rem)] pb-16">
      <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-14 px-5 md:px-8 lg:grid-cols-[1.08fr_1fr] lg:gap-10">
        <div className="copy-shade">
          <motion.div
            initial={{ opacity: 0, y: 12, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ duration: 0.9, ease }}
          >
            <Pill>designer & developer</Pill>
          </motion.div>

          <Headline
            as="h1"
            id="hero-title"
            delay={0.15}
            parts={["Hi, I’m", { em: "Kushal Yadav." }]}
            className="mt-7 max-w-[6em] text-balance text-[clamp(2.75rem,5.7vw,5.5rem)] font-medium leading-[0.96] tracking-[-0.045em] text-white"
          />

          <motion.p
            initial={{ opacity: 0, y: 20, filter: "blur(8px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ duration: 1, ease, delay: 0.75 }}
            className="mt-7 max-w-[29rem] text-pretty text-[1.06rem] leading-relaxed text-muted md:text-lg"
          >
            I trained a language model on children’s stories. Now I’m designing a Linux desktop and writing its
            compositor in Rust. I have strong opinions about window blur.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20, filter: "blur(8px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ duration: 1, ease, delay: 0.9 }}
            className="mt-9 flex flex-wrap items-center gap-3"
          >
            <a href="#work" className="btn btn-blue">
              My projects
              <span aria-hidden>↓</span>
            </a>
            <a href={SITE.github} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
              GitHub <span aria-hidden>↗</span>
            </a>
          </motion.div>
        </div>

        <div className="relative mx-auto w-full max-w-[520px] lg:mr-0">
          <TrainingCard />
        </div>
      </div>

      <motion.div
        aria-hidden
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.6, duration: 1 }}
        className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 font-mono text-[0.65rem] text-dim md:flex"
      >
        scroll
        <span className="relative h-8 w-px overflow-hidden bg-white/10">
          <span className="absolute inset-x-0 top-0 h-3 animate-[scrollcue_2.2s_ease-in-out_infinite] bg-blue-bright" />
        </span>
      </motion.div>
    </section>
  );
}
