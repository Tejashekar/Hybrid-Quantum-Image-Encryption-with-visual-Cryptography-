"use client";

/**
 * JourneyTimeline: the chapter rail beside the journey (desktop) and its compact
 * bar (mobile). Indicators light up as each chapter crosses the middle of the
 * screen; the line fills with scroll progress.
 */

import { useEffect, useState, type RefObject } from "react";
import { motion, useScroll, useSpring, type MotionValue } from "framer-motion";
import { APPROACH, DEVELOPMENT, IDEA, PRODUCT, RESEARCH, VALIDATION } from "@/content/journey";

export const CHAPTERS = [IDEA, RESEARCH, APPROACH, DEVELOPMENT, VALIDATION, PRODUCT].map((c, i) => ({
  id: `chapter-${String(i + 1).padStart(2, "0")}`,
  n: String(i + 1).padStart(2, "0"),
  title: c.title,
}));

/** Which chapter is in the middle of the screen, and how far through the journey the reader is. */
export function useJourneyProgress(track: RefObject<HTMLElement | null>) {
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: track, offset: ["start 60%", "end 60%"] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.4 });

  useEffect(() => {
    const els = track.current?.querySelectorAll<HTMLElement>("[data-chapter]");
    if (!els?.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number(e.target.getAttribute("data-chapter")));
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [track]);

  return { active, progress };
}

export function JourneyTimeline({ active, progress }: { active: number; progress: MotionValue<number> }) {
  return (
    <nav aria-label="Journey chapters" className="sticky top-28 hidden self-start lg:block">
      <div className="relative pl-6">
        <span aria-hidden className="absolute bottom-2 left-[7px] top-2 w-px bg-line" />
        <motion.span
          aria-hidden
          className="absolute bottom-2 left-[7px] top-2 w-px origin-top bg-gradient-to-b from-highlight to-accent"
          style={{ scaleY: progress }}
        />
        <ol className="space-y-5">
          {CHAPTERS.map((c, i) => {
            const state = i < active ? "done" : i === active ? "active" : "todo";
            return (
              <li key={c.id} className="relative">
                <span
                  aria-hidden
                  className={`absolute -left-6 top-1 h-[15px] w-[15px] rounded-full border-2 transition-all duration-500 ${
                    state === "active"
                      ? "border-highlight bg-highlight shadow-[0_0_14px_2px_color-mix(in_srgb,var(--highlight)_45%,transparent)]"
                      : state === "done"
                        ? "border-accent bg-accent"
                        : "border-line-strong bg-bg"
                  }`}
                />
                <a
                  href={`#${c.id}`}
                  aria-current={state === "active" ? "step" : undefined}
                  className={`block transition-colors duration-300 ${state === "todo" ? "text-muted/60 hover:text-muted" : "text-fg"}`}
                >
                  <span className={`block font-mono text-[11px] ${state === "active" ? "text-highlight" : "text-muted"}`}>{c.n}</span>
                  <span className="block text-sm">{c.title}</span>
                </a>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}

export function JourneyTimelineMobile({ active, progress }: { active: number; progress: MotionValue<number> }) {
  return (
    <div className="glass sticky top-14 z-20 -mx-4 mb-4 border-b border-line px-4 py-2.5 backdrop-blur-xl lg:hidden">
      <p className="font-mono text-[11px] text-muted">
        <span className="text-highlight">{CHAPTERS[active].n}</span> / 06 · <span className="text-fg">{CHAPTERS[active].title}</span>
      </p>
      <span className="mt-2 block h-px w-full bg-line">
        <motion.span className="block h-px origin-left bg-highlight" style={{ scaleX: progress }} />
      </span>
    </div>
  );
}
