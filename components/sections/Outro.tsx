import { SITE, STACK } from "@/lib/content";
import { Arrow, Star } from "./Marks";

export function About() {
  return (
    <section id="about" aria-labelledby="about-title" className="paper bio">
      <div className="folio-width">
        <div>
          <p className="folio-label"><Star /> About me</p>
          <h2 id="about-title">I like knowing <em>why it works.</em></h2>
        </div>
        <div className="bio-copy">
          <p>I’m Kushal, a data science student at SASTech. My favorite part of design is when a small visual decision turns into a programming problem.</p>
          <p>Take the black hole on this page. Before I could pull the letters apart, I had to find out exactly where your browser put each one. A perfectly reasonable way to spend an afternoon.</p>
          <p className="folio-label">Tools I use</p>
          <ul>{STACK.map(({name}) => <li key={name}>{name}</li>)}</ul>
        </div>
      </div>
    </section>
  );
}

export function Contact() {
  return (
    <section id="contact" className="correspondence" aria-labelledby="contact-title">
      <div className="folio-width">
        <p className="folio-label"><Star /> Contact</p>
        <h2 id="contact-title"><a href={`mailto:${SITE.email}`}>Say <em>hello.</em> <Arrow /></a></h2>
        <p>I’d love to see what you’re working on, especially the part you’re still figuring out.</p>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="correspondence">
      <div className="folio-width">
        <span>© 2026 Kushal Yadav</span>
        <a href={`mailto:${SITE.email}`}>Email <Arrow /></a>
        <a href={SITE.github} target="_blank" rel="noopener noreferrer">GitHub <Arrow /></a>
        <a href={SITE.instagram} target="_blank" rel="noopener noreferrer">Instagram <Arrow /></a>
        <a href="#top">Back to top <Arrow direction="up" /></a>
      </div>
    </footer>
  );
}
