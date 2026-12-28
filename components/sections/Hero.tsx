import Image from "next/image";
import { asset } from "@/lib/content";
import { Arrow, Star } from "./Marks";

export default function Hero() {
  return (
    <section id="top" aria-labelledby="hero-title" className="paper opening">
      <div className="folio-width cover">
        <div className="intro">
          <p className="folio-label intro-label"><Star /> Designer &amp; developer</p>
          <h1 id="hero-title">Kushal <em>Yadav<span>.</span></em></h1>
          <p className="intro-text">
            I design interfaces and build the systems behind them. Lately, that’s a language model and a Linux desktop.
            I was going to keep it simple.
          </p>
          <div className="intro-links">
            <a href="#work" className="solid-link">View my work <Arrow direction="down" /></a>
            <a href="#contact" className="inline-link">Get in touch <Arrow /></a>
          </div>
        </div>

        <a href="#aether" className="landscape" aria-label="Explore ΛETHER OS">
          <Image src={asset("/prints/horizon.webp")} alt="A lone hiker looks up at a black hole above the mountains." width={1536} height={1024} preload />
          <i aria-hidden /><i aria-hidden /><i aria-hidden />
          <span className="portal">Explore ΛETHER <Arrow direction="down" /></span>
        </a>
      </div>
    </section>
  );
}
