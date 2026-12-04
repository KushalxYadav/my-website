"use client";

import { animate, motion, useInView, type Variants } from "framer-motion";
import { Fragment, useEffect, useRef, useState, type ElementType, type ReactNode } from "react";

/* ---------------- GlassCard: glass + cursor spotlight on the border ---------------- */

export function GlassCard({
  as: Tag = "div",
  className = "",
  children,
  ...rest
}: { as?: ElementType; className?: string; children: ReactNode } & Record<string, unknown>) {
  const ref = useRef<HTMLElement>(null);
  const onMove = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  return (
    <Tag
      ref={ref}
      onPointerMove={onMove}
      onPointerEnter={() => ref.current?.style.setProperty("--spot", "1")}
      onPointerLeave={() => ref.current?.style.setProperty("--spot", "0")}
      className={`glass ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/* ---------------- Pill: "● project 01" ---------------- */

export function Pill({ children, pulse = false, className = "" }: { children: ReactNode; pulse?: boolean; className?: string }) {
  return (
    <span className={`pill ${className}`}>
      <span className={`dot ${pulse ? "dot-pulse" : ""}`} aria-hidden />
      {children}
    </span>
  );
}

/* ---------------- Reveal: fade + 20px up + blur → sharp ---------------- */

const revealVariants: Variants = {
  hidden: { opacity: 0, y: 20, filter: "blur(8px)" },
  show: (d: number = 0) => ({
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transitionEnd: { filter: "none" },
    transition: { duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: d },
  }),
};

export function Reveal({
  children,
  delay = 0,
  className = "",
  as = "div",
  amount = 0.25,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  as?: "div" | "p" | "li" | "section" | "span" | "article";
  amount?: number;
}) {
  const M = motion[as] as typeof motion.div;
  return (
    <M
      className={className}
      variants={revealVariants}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount }}
      custom={delay}
    >
      {children}
    </M>
  );
}

/* ---------------- Headline: word-by-word, the italic serif word arrives last ---------------- */

export type HeadlinePart = string | { em: string };

export function Headline({
  parts,
  as: Tag = "h2",
  className = "",
  delay = 0,
  id,
}: {
  parts: HeadlinePart[];
  as?: "h1" | "h2" | "h3";
  className?: string;
  delay?: number;
  id?: string;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });

  const plain: { w: string; em: boolean }[] = [];
  for (const p of parts) {
    if (typeof p === "string") p.split(/\s+/).filter(Boolean).forEach((w) => plain.push({ w, em: false }));
    else p.em.split(/\s+/).filter(Boolean).forEach((w) => plain.push({ w, em: true }));
  }
  const nPlain = plain.filter((x) => !x.em).length;
  let pi = 0;
  let ei = 0;
  const label = plain.map((x) => x.w).join(" ");

  return (
    <Tag ref={ref} id={id} className={className} aria-label={label}>
      {plain.map((x, i) => {
        const d = x.em ? delay + nPlain * 0.07 + 0.25 + ei++ * 0.09 : delay + pi++ * 0.07;
        return (
          <Fragment key={i}>
            <motion.span
              aria-hidden
              className={`inline-block will-change-transform ${x.em ? "serif-i" : ""}`}
              initial={{ opacity: 0, y: x.em ? 14 : 20, filter: "blur(10px)" }}
              animate={inView ? { opacity: 1, y: 0, filter: "blur(0px)" } : undefined}
              transition={{ duration: x.em ? 1.1 : 0.85, ease: [0.16, 1, 0.3, 1], delay: d }}
            >
              {x.w}
            </motion.span>
            {i < plain.length - 1 ? " " : null}
          </Fragment>
        );
      })}
    </Tag>
  );
}

/* ---------------- CountUp ---------------- */

export function CountUp({
  to,
  from = 0,
  decimals = 0,
  duration = 1.8,
  delay = 0,
  className = "",
}: {
  to: number;
  from?: number;
  decimals?: number;
  duration?: number;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const [v, setV] = useState(to); // SSR / no-JS shows the final number

  useEffect(() => {
    if (!inView) {
      setV(from);
      return;
    }
    const c = animate(from, to, {
      duration,
      delay,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (x) => setV(x),
    });
    return () => c.stop();
  }, [inView, from, to, duration, delay]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {v.toFixed(decimals)}
    </span>
  );
}

/* ---------------- Link button that degrades to "coming soon" ---------------- */

export function MaybeLink({
  href,
  className,
  children,
}: {
  href: string | null;
  className: string;
  children: ReactNode;
}) {
  if (!href)
    return (
      <span className={className} aria-disabled="true" title="Link coming soon">
        {children}
        <span className="sr-only"> (coming soon)</span>
      </span>
    );
  const external = href.startsWith("http");
  return (
    <a href={href} className={className} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {children}
    </a>
  );
}
