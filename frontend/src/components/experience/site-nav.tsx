"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useScroll, useSpring } from "framer-motion";
import { ArrowUp, ArrowUpRight } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { QMark } from "./logo";

const LINKS = [
  { href: "#intro", label: "About" },
  { href: "#overview", label: "Pipelines" },
  { href: "#pipeline", label: "Demo" },
  { href: "#journey", label: "Journey" },
];

/**
 * Site navigation. Over the story it shows section links and a persistent
 * "Launch app" button (so the introduction can always be skipped). Once the
 * studio fills the screen it switches to workspace mode: a "Q-CRYPT / Studio"
 * breadcrumb and a way back to the story.
 */
export function SiteNav() {
  const [scrolled, setScrolled] = useState(false);
  const [inApp, setInApp] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 200, damping: 40, mass: 0.3 });

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
      const app = document.getElementById("app")?.getBoundingClientRect();
      setInApp(Boolean(app && app.top <= 72 && app.bottom > 120)); // studio sits 64px down (scroll-padding)
      // The section crossing 40% of the viewport is the current one.
      const line = window.innerHeight * 0.4;
      let current: string | null = null;
      for (const l of LINKS) {
        const r = document.querySelector(l.href)?.getBoundingClientRect();
        if (r && r.top <= line && r.bottom > line) current = l.href;
      }
      setActive(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-colors duration-500 ${
        inApp
          ? "border-b border-line bg-workspace/90 backdrop-blur-xl"
          : scrolled
            ? "border-b border-line bg-bg/80 backdrop-blur-xl backdrop-saturate-150"
            : "border-b border-transparent"
      }`}
    >
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <a
            href="#top"
            aria-label="Q-CRYPT home"
            tabIndex={scrolled ? undefined : -1}
            aria-hidden={scrolled ? undefined : true}
            className={`nav-brand inline-flex items-center gap-2 text-sm font-semibold tracking-tight transition-opacity duration-300 ${
              scrolled ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
          >
            <span data-nav-brand className="inline-flex items-center gap-2">
              <QMark size={24} className="text-fg" />
              <span>
                Q<span className="text-highlight">-</span>CRYPT
              </span>
            </span>
          </a>
          <AnimatePresence>
            {inApp && (
              <motion.span
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -6 }}
                className="flex items-center gap-2 text-sm text-muted"
              >
                <span className="text-line-strong">/</span>
                <span className="text-fg">Studio</span>
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {inApp ? (
            <motion.a
              key="back"
              href="#journey"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="press group hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-muted hover:bg-subtle hover:text-fg md:flex"
            >
              <ArrowUp size={14} className="transition-transform duration-300 group-hover:-translate-y-0.5" /> Back to the
              story
            </motion.a>
          ) : (
            <motion.nav
              key="links"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="hidden items-center gap-1 text-sm md:flex"
              aria-label="Sections"
            >
              {LINKS.map((l) => {
                const on = active === l.href;
                return (
                  <a
                    key={l.href}
                    href={l.href}
                    aria-current={on ? "location" : undefined}
                    className={`relative rounded-full px-3 py-1.5 transition-colors duration-300 ${
                      on ? "text-fg" : "text-muted hover:text-fg"
                    }`}
                  >
                    {on && (
                      <motion.span
                        layoutId="nav-active"
                        transition={{ type: "spring", stiffness: 380, damping: 34 }}
                        className="absolute inset-0 rounded-full border border-line-strong bg-subtle"
                      >
                        <span className="absolute inset-x-3 -bottom-px h-px bg-gradient-to-r from-transparent via-highlight to-transparent" />
                      </motion.span>
                    )}
                    <span className="relative">{l.label}</span>
                  </a>
                );
              })}
            </motion.nav>
          )}
        </AnimatePresence>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          {inApp ? (
            <span className="flex h-8 items-center gap-1.5 rounded-full border border-line-strong px-3 font-mono text-[11px] text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-ok" /> In the studio
            </span>
          ) : (
            <a href="#app" className="btn-primary group flex h-8 items-center gap-1 rounded-full pl-3.5 pr-2.5 text-xs font-medium">
              Launch app{" "}
              <ArrowUpRight size={14} className="transition-transform duration-300 group-hover:-translate-y-px group-hover:translate-x-px" />
            </a>
          )}
        </div>
      </div>
      <motion.div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-px origin-left bg-accent"
        style={{ scaleX: progress, opacity: scrolled && !inApp ? 0.8 : 0 }}
      />
    </header>
  );
}
