"use client";

import { CountUp, GlassCard, Headline, MaybeLink, Reveal } from "@/components/ui/primitives";
import { LINKS } from "@/lib/content";
import { BentoCard } from "./parts";
import TokenizerViz from "./TokenizerViz";
import RaceViz from "./RaceViz";
import BenchmarkViz from "./BenchmarkViz";
import LevelChart from "./LevelChart";
import TrainingCard from "@/components/sections/TrainingCard";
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
    <section id="ncm" aria-labelledby="ncm-title" className="relative overflow-x-clip py-28 md:py-36">
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <div className="grid items-center gap-14 lg:grid-cols-[1.12fr_1fr]">
          <div className="copy-shade">
            <p className="folio-label text-blue-bright">01 / Machine learning</p>
            <Headline
              id="ncm-title"
              parts={["NCM-Mini", { em: "in PyTorch" }]}
              className="mt-6 text-balance text-[clamp(2.3rem,5.4vw,4.6rem)] font-medium leading-none tracking-[-0.04em] text-white"
            />
            <Reveal as="p" className="mt-10 text-balance text-[clamp(1.48rem,2.2vw,2.15rem)] font-medium leading-[1.18] tracking-[-0.03em] text-white">
              Could a language model sketch out the <em className="serif-i text-blue-bright">gist</em> of a story before filling in the words?
            </Reveal>
            <Reveal delay={0.1}>
              <p className="mt-6 max-w-lg leading-relaxed text-muted">
                I read the Next-Concept Modeling paper (Kumbong et al., 2026) and built a version small enough to train
                on my MacBook. I wanted to see how much faster it could write, and what it would lose along the way.
              </p>
            </Reveal>
          </div>
          <div className="mx-auto w-full max-w-[520px]"><TrainingCard /></div>
        </div>

        {/* bento */}
        <div className="mt-16 grid grid-cols-1 gap-4 md:mt-24 md:gap-5 lg:grid-cols-12">
          <BentoCard
            id="ncm-tok"
            className="lg:col-span-7"
            label="a · tokenizer"
            title="A story in five layers"
            caption="I built a tokenizer with a multiscale residual VQ-VAE. It sketches 64 bytes of text in just four codes, then adds the missing detail over four more layers."
          >
            <TokenizerViz />
          </BentoCard>
          <BentoCard
            id="ncm-race"
            className="lg:col-span-5"
            label="b · generator"
            title="Five passes"
            caption="My transformer predicts a whole layer at once. It generates 64 bytes in five steps. The autoregressive model needs one step per byte."
          >
            <RaceViz />
          </BentoCard>
          <BentoCard
            id="ncm-bench"
            className="lg:col-span-12"
            label="c · benchmark"
            title="How it did on TinyStories"
            caption="I could have stopped at the speed chart and had a lovely afternoon. On the same stories, my model needed more than three times as many bits per byte."
          >
            <BenchmarkViz />
          </BentoCard>
        </div>

        {/* stats */}
        <div className="mt-24 md:mt-32">
          <Headline
            parts={["What the speed", { em: "cost me." }]}
            className="text-balance text-[clamp(2rem,4.2vw,3.4rem)] font-medium leading-[1.02] tracking-[-0.04em] text-white"
          />
          <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 md:gap-5">
            <Stat label="faster sampling than the autoregressive baseline">
              <CountUp to={10} from={1} />–<CountUp to={14} from={1} delay={0.1} />
              <span className="text-blue-bright">×</span>
            </Stat>
            <Stat muted delay={0.08} label="bits per byte for NCM vs. the baseline. Lower is better.">
              <CountUp to={3.6} decimals={1} /> <span className="text-[0.55em] text-dim">vs</span>{" "}
              <CountUp to={1.14} decimals={2} />
            </Stat>
            <Stat delay={0.16} label="parameters in the two models I trained">
              <CountUp to={5} from={0} />M <span className="text-[0.55em] text-dim">&amp;</span> <CountUp to={26} />M
            </Stat>
            <Stat delay={0.24} label="active codes per level after I fixed codebook collapse">
              <CountUp to={33} /> <span className="text-blue-bright">→</span> <CountUp to={400} duration={2.2} delay={0.3} />+
            </Stat>
          </ul>
          <Reveal>
            <p className="mt-5 font-mono text-[0.7rem] text-dim">TinyStories · MacBook GPU · Apple MPS, bf16</p>
          </Reveal>
        </div>

        {/* deeper cards */}
        <div className="mt-16 grid grid-cols-1 gap-4 md:mt-20 md:gap-5 lg:grid-cols-12">
          <BentoCard
            id="ncm-gap"
            className="lg:col-span-7"
            label="d · analysis"
            title="Where the model got stuck"
            caption="At 26M parameters, the model got better at the details. The first layer stayed at unigram entropy. It still couldn’t tell which gist codes went together, so I’m looking at the tokenizer next."
          >
            <LevelChart />
          </BentoCard>
          <BentoCard
            id="ncm-collapse"
            className="lg:col-span-5"
            label="e · debugging"
            title="The 33-code rut"
            caption="My tokenizer kept picking the same 33 codes per level. When I switched to 32-dimensional quantization, it started using over 400."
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
            {LINKS.ncmRepo && <MaybeLink href={LINKS.ncmRepo} className="btn btn-blue">
              GitHub repo <span aria-hidden>↗</span>
            </MaybeLink>}
            {LINKS.ncmWriteup && <MaybeLink href={LINKS.ncmWriteup} className="btn btn-ghost">
              Read my notes
            </MaybeLink>}
            <a href="#aether" className="btn btn-ghost">Next project · ΛETHER OS ↓</a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
