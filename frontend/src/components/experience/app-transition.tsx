"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, useMotionValueEvent, useScroll, useTransform } from "framer-motion";
import { QMark } from "./logo";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Scroll-progress windows for each part of the hand-off (0 → 1 across the pinned span).
// The studio section overlaps the last ~40vh of this one, so the flight finishes
// while the workspace rises over the frame.
const FLY = [0.12, 0.58] as const; // brand travels into the navigation bar
const DOCK = 0.6; // nav brand takes over from the flying one
const PINNED = 0.001; // above this, the section is pinned and the brand flies in the overlay

function Brand() {
  return (
    <span className="flex items-center gap-[29px]">
      <QMark size={88} className="text-fg" />
      <span className="text-[51px] font-semibold leading-none tracking-tight">
        Q<span className="text-highlight">-</span>CRYPT
      </span>
    </span>
  );
}

/**
 * The bridge between the story and the product, about half a screen of pinned scroll:
 *  - the closing copy fades away,
 *  - the background shifts from the story's ambient light to the flat workspace tone,
 *  - the Q-CRYPT brand flies from the centre into the navigation bar,
 *  - the studio section then rises over the final frame (see AppStage), its window
 *    opening under a beam of light.
 * Everything is driven by scroll position, so it is exactly reversible.
 *
 * The brand is drawn twice: in the page (before the section pins) and in a fixed
 * overlay above the header (while pinned). Both sit at the same pixel position when
 * the swap happens, and only the overlay can pass over the header's glass to dock.
 */
export function AppTransition() {
  const section = useRef<HTMLElement>(null);
  const pinned = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLDivElement>(null); // untransformed box we measure from
  const flight = useRef({ dx: 0, dy: 0, s: 0.27 });
  const [home, setHome] = useState<{ left: number; top: number } | null>(null);

  const { scrollYProgress: p } = useScroll({ target: section, offset: ["start start", "end end"] });

  // Measure where the brand sits while pinned, and where the nav brand mark lives.
  useEffect(() => {
    const measure = () => {
      const a = anchor.current?.getBoundingClientRect();
      const pin = pinned.current?.getBoundingClientRect();
      const target = document.querySelector<HTMLElement>("[data-nav-brand]")?.getBoundingClientRect();
      if (!a || !pin || !target || !a.height) return;
      const top = a.top - pin.top; // position inside the pinned (top: 0) frame
      flight.current = {
        dx: target.left + target.width / 2 - (a.left + a.width / 2),
        dy: target.top + target.height / 2 - (top + a.height / 2),
        s: target.height / a.height,
      };
      setHome({ left: a.left, top });
    };
    const raf = requestAnimationFrame(measure);
    const ro = new ResizeObserver(measure);
    if (anchor.current) ro.observe(anchor.current);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const t = (v: number) => easeInOut(clamp01((v - FLY[0]) / (FLY[1] - FLY[0])));
  const brandX = useTransform(p, (v) => t(v) * flight.current.dx);
  const brandY = useTransform(p, (v) => t(v) * flight.current.dy);
  const brandScale = useTransform(p, (v) => 1 + t(v) * (flight.current.s - 1));
  const flyOpacity = useTransform(p, [0, PINNED, 0.05, DOCK - 0.03, DOCK + 0.02], [0, 0.6, 1, 1, 0]);
  const inPageOpacity = useTransform(p, (v) => (v > PINNED ? 0 : 0.6));

  const copyOpacity = useTransform(p, [0, 0.06, 0.26], [1, 1, 0]);
  const copyY = useTransform(p, [0.06, 0.26], [0, -28]);
  const tagOpacity = useTransform(p, [0.3, 0.45, 0.7, 0.85], [0, 1, 1, 0]);
  const tagY = useTransform(p, [0.3, 0.45], [14, 0]);

  const ambient = useTransform(p, [0.1, 0.6], [1, 0]);
  const workspace = useTransform(p, [0.1, 0.7], [0, 1]);
  const grid = useTransform(p, [0.4, 0.9], [0, 0.35]);

  // Hide the nav brand while its twin is in flight; reveal it the moment it docks.
  useMotionValueEvent(p, "change", (v) => {
    const html = document.documentElement;
    if (v > 0.02 && v < DOCK) html.dataset.brand = "flying";
    else delete html.dataset.brand;
  });
  useEffect(() => () => void delete document.documentElement.dataset.brand, []);

  return (
    <section ref={section} aria-label="Entering the studio" className="relative h-[150vh]">
      <div ref={pinned} className="sticky top-0 h-[100svh] overflow-hidden">
        {/* Background: story light → workspace tone */}
        <motion.div aria-hidden style={{ opacity: ambient }} className="absolute inset-0">
          <div className="ambient absolute left-1/2 top-1/2 h-[720px] w-[1100px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl" />
        </motion.div>
        <motion.div aria-hidden style={{ opacity: workspace }} className="absolute inset-0 bg-[var(--workspace)]" />
        <motion.div
          aria-hidden
          style={{ opacity: grid }}
          className="bg-grid absolute inset-0 [mask-image:linear-gradient(to_bottom,transparent,black_40%,black)]"
        />

        <div className="relative flex h-full flex-col items-center justify-start px-4 pt-[22vh] text-center">
          {/* Closing copy, which fades away */}
          <motion.div style={{ opacity: copyOpacity, y: copyY }} className="mb-12 max-w-xl">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-highlight">End of the story</p>
            <p className="mt-4 text-[clamp(1.6rem,3.6vw,2.6rem)] font-semibold leading-tight tracking-[-0.03em]">
              Everything you just read{" "}
              <span className="font-serif font-normal italic tracking-[-0.01em] text-accent-gradient">runs here.</span>
            </p>
          </motion.div>

          {/* Brand, in the page (static box we measure from) */}
          <div ref={anchor} className="relative" aria-hidden>
            <motion.div style={{ opacity: inPageOpacity }}>
              <Brand />
            </motion.div>
          </div>

          {/* What you are entering */}
          <motion.p style={{ opacity: tagOpacity, y: tagY }} className="mt-10 flex items-center gap-3 font-mono text-xs text-muted">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ok" />
            Entering the studio · upload · encrypt · share · recover
          </motion.p>
        </div>
      </div>

      {/* Brand, in flight: a fixed layer above the header so it can visibly dock there */}
      {home &&
        createPortal(
          <motion.div
            aria-hidden
            data-flying-brand
            style={{ left: home.left, top: home.top, x: brandX, y: brandY, scale: brandScale, opacity: flyOpacity }}
            className="pointer-events-none fixed z-[60] will-change-transform"
          >
            <Brand />
          </motion.div>,
          document.body,
        )}
    </section>
  );
}
