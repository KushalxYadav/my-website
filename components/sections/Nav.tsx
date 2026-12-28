"use client";

import { useEffect, useRef, useState } from "react";
import { SITE } from "@/lib/content";
import { Arrow } from "./Marks";

export default function Nav() {
  const ref = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const header = ref.current!;
    const ncm = document.getElementById("ncm")!;
    const about = document.getElementById("about")!;
    const aether = document.getElementById("aether")!;
    const update = () => {
      const middle = header.offsetHeight / 2;
      const start = ncm.getBoundingClientRect().top;
      const end = about.getBoundingClientRect().top;
      header.classList.toggle("on-ink", start < middle && end > middle);
      header.classList.toggle("in-space", aether.getBoundingClientRect().top < middle && end > middle);
      header.classList.toggle("pinned", window.scrollY > 10);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && header.contains(document.activeElement)) {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("keydown", escape);
    };
  }, []);

  return (
    <header ref={ref} className={`masthead ${open ? "expanded" : ""}`}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <nav className="folio-width" aria-label="Primary">
        <a href="#top" className="monogram" aria-label="Kushal Yadav, back to top" onClick={() => setOpen(false)}>KY<span>.</span></a>
        <button type="button" ref={toggle} aria-controls="site-links" aria-expanded={open}
          className="menu-toggle" onClick={() => setOpen(!open)}>
          {open ? "Close" : "Menu"} <span aria-hidden />
        </button>
        <div id="site-links" className="site-links" onClick={() => setOpen(false)}>
          <a href="#work">Work</a>
          <a href="#about">About</a>
          <a href="#contact">Contact</a>
          <a href={SITE.github} target="_blank" rel="noopener noreferrer" className="github-link">GitHub <Arrow /></a>
        </div>
      </nav>
    </header>
  );
}
