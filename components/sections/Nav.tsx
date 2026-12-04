"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { NAV_LINKS } from "@/lib/content";

export function Logo({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={`grid place-items-center rounded-[28%] bg-gradient-to-b from-blue-bright to-blue font-semibold tracking-tight text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_0_24px_-6px_rgba(59,130,246,0.9)] ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      KY
    </span>
  );
}

export default function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [active, setActive] = useState<string>("");
  const [open, setOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const y = window.scrollY;
      setScrolled(y > 12);
      const vh = window.innerHeight;
      const ae = document.getElementById("aether")?.getBoundingClientRect();
      const tr = document.getElementById("transition")?.getBoundingClientRect();
      const inAether = !!ae && ae.top < vh * 0.5 && ae.bottom > vh * 0.5;
      const inTransitionDark = !!tr && tr.top < -(tr.height - vh) * 0.6 && tr.bottom > 0;
      const focusInside = navRef.current?.contains(document.activeElement) ?? false;
      setHidden((inAether || inTransitionDark) && !focusInside);

      // active section
      let cur = "";
      for (const l of NAV_LINKS) {
        const el = document.querySelector(l.href);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.top < vh * 0.45 && r.bottom > vh * 0.45) cur = l.href;
      }
      if (cur === "#work") {
        // NCM lives inside #work; prefer the more specific link
        const n = document.getElementById("ncm")?.getBoundingClientRect();
        if (n && n.top < vh * 0.45 && n.bottom > vh * 0.45) cur = "#ncm";
      }
      setActive(cur);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header
      ref={navRef}
      className={`fixed inset-x-0 top-0 z-50 transition-[opacity,transform] duration-700 ease-out-expo ${
        hidden ? "pointer-events-none -translate-y-2 opacity-0" : "opacity-100"
      }`}
    >
      <nav
        aria-label="Primary"
        className={`mx-auto flex h-[var(--nav-h)] max-w-7xl items-center justify-between gap-4 px-5 transition-colors duration-500 md:px-8 ${
          scrolled ? "" : ""
        }`}
      >
        <div
          aria-hidden
          className={`pointer-events-none absolute inset-0 -z-10 border-b transition-all duration-500 ${
            scrolled
              ? "border-white/[0.06] bg-[#05070a]/60 backdrop-blur-xl backdrop-saturate-150"
              : "border-transparent bg-transparent"
          }`}
        />
        <a href="#top" className="flex items-center gap-2.5 rounded-lg" aria-label="Kushal Yadav, back to top">
          <Logo size={30} />
          <span className="whitespace-nowrap text-[0.95rem] font-medium tracking-tight text-fg">Kushal Yadav</span>
        </a>

        <ul className="hidden items-center gap-1 rounded-full border border-white/[0.07] bg-white/[0.02] p-1 lg:flex">
          {NAV_LINKS.map((l) => (
            <li key={l.href}>
              <a
                href={l.href}
                aria-current={active === l.href ? "true" : undefined}
                className={`relative block rounded-full px-3.5 py-1.5 text-[0.84rem] transition-colors duration-300 ${
                  active === l.href ? "text-white" : "text-muted hover:text-fg"
                }`}
              >
                {active === l.href && (
                  <motion.span
                    layoutId="nav-active"
                    className="absolute inset-0 -z-10 rounded-full bg-blue/20 shadow-[inset_0_0_0_1px_rgba(77,168,255,0.35)]"
                    transition={{ type: "spring", stiffness: 380, damping: 34 }}
                  />
                )}
                {l.label}
              </a>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-3">
          <span className="pill hidden xl:inline-flex" aria-label="Status: building ΛETHER OS">
            <span className="dot dot-pulse" aria-hidden />
            building ΛETHER OS
          </span>
          <a href="#contact" className="btn btn-blue hidden !h-9 !px-4 !text-[0.84rem] sm:inline-flex">
            Get in touch
          </a>
          <button
            type="button"
            className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[0.03] lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            <span className="relative block h-3 w-4" aria-hidden>
              <span
                className={`absolute left-0 h-px w-4 bg-fg transition-transform duration-300 ${open ? "top-1.5 rotate-45" : "top-0.5"}`}
              />
              <span
                className={`absolute left-0 h-px w-4 bg-fg transition-transform duration-300 ${open ? "top-1.5 -rotate-45" : "top-2.5"}`}
              />
            </span>
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-menu"
            initial={{ opacity: 0, y: -8, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -8, filter: "blur(6px)" }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="glass mx-4 mt-1 !rounded-2xl !bg-[#070a10]/90 p-2 lg:hidden"
          >
            <ul className="flex flex-col">
              {NAV_LINKS.map((l) => (
                <li key={l.href}>
                  <a
                    href={l.href}
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between rounded-xl px-4 py-3 text-fg hover:bg-white/5"
                  >
                    {l.label}
                    <span className="font-mono text-xs text-dim" aria-hidden>
                      ↘
                    </span>
                  </a>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t border-white/5 px-4 py-3">
              <span className="pill !border-0 !bg-transparent !px-0">
                <span className="dot dot-pulse" aria-hidden />
                building ΛETHER OS
              </span>
              <a href="#contact" onClick={() => setOpen(false)} className="btn btn-blue !h-9 !px-4 !text-sm">
                Get in touch
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
