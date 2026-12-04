"use client";

import { CountUp, GlassCard, Headline, MaybeLink, Pill, Reveal } from "@/components/ui/primitives";
import { LINKS } from "@/lib/content";
import { BentoCard, ScrollStatement } from "./parts";
import TokenizerViz from "./TokenizerViz";
import RaceViz from "./RaceViz";
import BenchmarkViz from "./BenchmarkViz";
import LevelChart from "./LevelChart";
import CodebookViz from "./CodebookViz";

function Stat({ children, label, muted = false, delay = 0 }: { children: React.ReactNode; label: string; muted?: boolean; delay?: number }) {
  return (
    <Reveal as="li" delay={delay}>
      <GlassCard className="flex h-full flex-col justify-between gap-6 p-6">
        <p
          className={`text-[clamp(2.2rem,4vw,3.1rem)] font-medium leading-none tracking-[-0.045em] ${
            muted ? "text-muted" : "text-white"
          }`}
        >
          {children}
        </p>
        <p className={`text-[0.88rem] leading-snug ${muted ? "text-dim" : "text-muted"}`}>{label}</p>
      </GlassCard>
    </Reveal>
  );
}

export default function NcmSection() {
  return (
    <section id="ncm" aria-labelledby="ncm-title" className="relative py-24 md:py-36">
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <Reveal>
          <Pill>project 01</Pill>
        </Reveal>
        <Headline
          id="ncm-title"
          parts={["NCM-Mini: Next-Concept Modeling", { em: "from scratch" }]}
          className="mt-6 max-w-4xl text-[clamp(2.3rem,5.4vw,4.6rem)] font-medium leading-[1] tracking-[-0.04em] text-white"
        />

        <div className="mt-14 grid grid-cols-1 gap-10 md:mt-20 lg:grid-cols-[1.35fr_1fr] lg:gap-20">
          <ScrollStatement
            className="text-[clamp(1.6rem,3.1vw,2.6rem)] font-medium leading-[1.18] tracking-[-0.03em] text-white"
            parts={["Most language models write one token at a time. This one writes the", { em: "gist" }, "first, then the detail."]}
          />
          <Reveal delay={0.1} className="lg:pt-3">
            <p className="text-[1.02rem] leading-relaxed text-muted">
              Next-Concept Modeling (Kumbong et al., 2026) first generates a rough gist of the text, then adds detail level
              by level, predicting every code within a level in parallel. I implemented it from scratch in PyTorch to see
              how it works and what it costs.
            </p>
          </Reveal>
        </div>

        {/* bento */}
        <div className="mt-16 grid grid-cols-1 gap-4 md:mt-24 md:gap-5 lg:grid-cols-12">
          <BentoCard
            id="ncm-tok"
            className="lg:col-span-7"
            label="a · tokenizer"
            title="The tokenizer"
            caption="A multiscale residual VQ-VAE. EMA codebooks, dead-code reset, nested dropout, straight-through estimator."
          >
            <TokenizerViz />
          </BentoCard>
          <BentoCard
            id="ncm-race"
            className="lg:col-span-5"
            label="b · generator"
            title={
              <>
                5 steps, not 64
              </>
            }
            caption="A transformer predicts each level’s codes in one parallel pass: block-diagonal attention, teacher forcing, conditioning corruption."
          >
            <RaceViz />
          </BentoCard>
          <BentoCard
            id="ncm-bench"
            className="lg:col-span-12"
            label="c · benchmark"
            title="The honest benchmark"
            caption="A parameter-matched autoregressive byte model, and a benchmark that measures quality (bits/byte) and sampling speed on the same validation data."
          >
            <BenchmarkViz />
          </BentoCard>
        </div>

        {/* stats */}
        <div className="mt-24 md:mt-32">
          <Headline
            parts={["Numbers,", { em: "including" }, "the bad one."]}
            className="text-[clamp(2rem,4.2vw,3.4rem)] font-medium leading-[1.02] tracking-[-0.04em] text-white"
          />
          <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 md:gap-5">
            <Stat label="faster sampling than the autoregressive baseline">
              <CountUp to={10} from={1} />–<CountUp to={14} from={1} delay={0.1} />
              <span className="text-blue-bright">×</span>
            </Stat>
            <Stat muted delay={0.08} label="bits/byte, NCM vs AR. NCM is worse, and that’s the interesting part.">
              <CountUp to={3.6} decimals={1} /> <span className="text-[0.55em] text-dim">vs</span>{" "}
              <CountUp to={1.14} decimals={2} />
            </Stat>
            <Stat delay={0.16} label="parameters, for a small scaling study">
              <CountUp to={5} from={0} />M <span className="text-[0.55em] text-dim">&amp;</span> <CountUp to={26} />M
            </Stat>
            <Stat delay={0.24} label="codes used per level, after the codebook fix">
              <CountUp to={33} /> <span className="text-blue-bright">→</span> <CountUp to={400} duration={2.2} delay={0.3} />+
            </Stat>
          </ul>
          <Reveal>
            <p className="mt-5 font-mono text-[0.7rem] text-dim">TinyStories · trained on a MacBook GPU (Apple MPS, bf16)</p>
          </Reveal>
        </div>

        {/* deeper cards */}
        <div className="mt-16 grid grid-cols-1 gap-4 md:mt-20 md:gap-5 lg:grid-cols-12">
          <BentoCard
            id="ncm-gap"
            className="lg:col-span-7"
            label="d · analysis"
            title="Why the quality gap"
            caption="Scaling up only improved the fine levels. The coarsest codes stayed at unigram entropy, so the generator never learned which gist codes go together. The next fix belongs in the tokenizer, not in a bigger generator."
          >
            <LevelChart />
          </BentoCard>
          <BentoCard
            id="ncm-collapse"
            className="lg:col-span-5"
            label="e · debugging"
            title="Debugging codebook collapse"
            caption="Switching to low-dimensional (32-d) quantization brought dead codes back to life."
          >
            <CodebookViz />
          </BentoCard>
        </div>

        {/* section footer */}
        <Reveal className="mt-12 flex flex-col items-start justify-between gap-6 border-t border-white/[0.06] pt-8 md:flex-row md:items-center">
          <ul className="flex flex-wrap gap-2 font-mono text-[0.7rem] text-muted" aria-label="Stack">
            {["Python", "PyTorch (MPS/CUDA)", "NumPy"].map((s) => (
              <li key={s} className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5">
                {s}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <MaybeLink href={LINKS.ncmRepo} className="btn btn-blue">
              GitHub repo <span aria-hidden>↗</span>
            </MaybeLink>
            <MaybeLink href={LINKS.ncmWriteup} className="btn btn-ghost">
              Read the write-up
            </MaybeLink>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
