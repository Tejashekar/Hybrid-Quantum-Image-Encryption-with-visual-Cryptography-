"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { motion, useScroll, useTransform } from "framer-motion";
import { Wordmark } from "./logo";

/**
 * The studio's code (the largest part of the page) is split out and fetched only
 * as the reader approaches it, so the story loads and becomes interactive first.
 */
const EncryptionWorkspace = dynamic(
  () => import("@/components/workspace/encryption-workspace").then((m) => m.EncryptionWorkspace),
  { ssr: false, loading: () => <StudioPlaceholder /> },
);

function StudioPlaceholder() {
  return (
    <div className="grid min-h-[70vh] place-items-center" role="status">
      <span className="flex items-center gap-2 font-mono text-xs text-muted">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-highlight" /> Loading the studio
      </span>
    </div>
  );
}

/** True once `ref` comes within `margin` of the viewport (and stays true). */
function useNear(ref: React.RefObject<HTMLElement | null>, margin = "1200px") {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: `${margin} 0px` },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin]);
  return near;
}

/**
 * The product itself. The section overlaps the end of the transition (negative
 * top margin), so the workspace rises over the transition's final frame instead
 * of arriving after an empty screen. A beam of light opens across the top of the
 * window as it rises; the header switches to workspace mode once it settles.
 */
export function AppStage() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start 30%"] });
  const scale = useTransform(scrollYProgress, [0, 1], [0.94, 1]);
  const y = useTransform(scrollYProgress, [0, 1], [56, 0]);
  const opacity = useTransform(scrollYProgress, [0, 0.3], [0.3, 1]);
  const beam = useTransform(scrollYProgress, [0, 0.7], [0, 1]);
  const beamGlow = useTransform(scrollYProgress, [0, 0.5, 1], [0, 1, 0.35]);
  const near = useNear(ref);

  return (
    <section
      aria-label="Q-CRYPT studio"
      className="relative z-10 -mt-[40vh] bg-[linear-gradient(to_bottom,transparent,var(--workspace)_40vh)] pb-24"
    >
      <div
        aria-hidden
        className="bg-grid pointer-events-none absolute inset-x-0 bottom-0 top-[40vh] opacity-35 [mask-image:linear-gradient(to_bottom,black,transparent_60%)]"
      />
      {/* #app anchors the window itself, so "Launch app" lands on the workspace. */}
      <div id="app" ref={ref} className="relative mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        <h2 className="sr-only">Studio</h2>
        {/* The beam: opens across the window's top edge as it rises */}
        <div aria-hidden className="pointer-events-none absolute inset-x-4 top-0 sm:inset-x-6">
          <motion.div
            style={{ opacity: beamGlow }}
            className="absolute inset-x-[10%] -top-10 h-20 rounded-[100%] bg-[radial-gradient(ellipse_at_center,var(--glow),transparent_70%)] blur-2xl"
          />
          <motion.div
            style={{ scaleX: beam }}
            className="h-px origin-center bg-gradient-to-r from-transparent via-highlight to-transparent"
          />
        </div>
        <motion.div
          style={{ scale, y, opacity }}
          className="window-glow relative origin-top overflow-clip rounded-[20px] bg-surface"
        >
          {near ? <EncryptionWorkspace /> : <StudioPlaceholder />}
        </motion.div>
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-workspace">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-12 sm:px-6 md:flex-row md:items-end md:justify-between">
        <div>
          <Wordmark className="text-sm" />
          <p className="mt-3 max-w-md text-xs leading-relaxed text-muted">
            Default mode: AES-256-GCM-SIV. Research configurations A–E are classical simulations of quantum-inspired
            transformations and are not for protecting real images. Not post-quantum cryptography.
          </p>
        </div>
        <nav className="flex gap-5 text-xs text-muted" aria-label="Footer">
          <a href="#intro" className="hover:text-fg">
            About
          </a>
          <a href="#overview" className="hover:text-fg">
            Pipelines
          </a>
          <a href="#pipeline" className="hover:text-fg">
            Demo
          </a>
          <a href="#journey" className="hover:text-fg">
            Journey
          </a>
          <a href="#app" className="hover:text-fg">
            Studio
          </a>
        </nav>
      </div>
    </footer>
  );
}
