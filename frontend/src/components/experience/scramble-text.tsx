"use client";

import { useEffect, useRef, useState } from "react";

const GLYPHS = "0123456789ABCDEF";

/**
 * Text that "decrypts" from hex noise into its final value, left to right.
 * Starts when `play` becomes true (or when scrolled into view if `onView`).
 * Screen readers always get the final text.
 */
export function ScrambleText({
  text,
  play = true,
  onView = false,
  duration = 900,
  delay = 0,
  className = "",
}: {
  text: string;
  play?: boolean;
  onView?: boolean;
  duration?: number;
  delay?: number;
  className?: string;
}) {
  const [shown, setShown] = useState(text);
  const [inView, setInView] = useState(!onView);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!onView || !ref.current) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [onView]);

  useEffect(() => {
    if (!play || !inView) return;
    // Reduced motion: keep the final text (the initial state) and skip the effect.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let start = 0;
    const tick = (now: number) => {
      if (!start) start = now;
      const t = Math.max(0, now - start - delay) / duration;
      const settled = Math.floor(Math.min(1, t) * text.length);
      let out = "";
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        out += i < settled || ch === " " ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      setShown(out);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [play, inView, text, duration, delay]);

  return (
    <span ref={ref} className={className}>
      <span aria-hidden>{shown}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}
