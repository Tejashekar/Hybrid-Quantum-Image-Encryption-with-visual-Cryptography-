"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowDown } from "lucide-react";
import { DriftField } from "./drift-field";
import { useIntroDone } from "./loading-screen";
import { QMark } from "./logo";

const NAME = "Q-CRYPT";
const ease = [0.16, 1, 0.3, 1] as const;

/**
 * The identity screen that follows the loader: the mark emerges from the
 * centre over a soft glow, the name assembles letter by letter, then the
 * tagline and an Explore control. Scrolling away gently recedes the whole
 * composition.
 */
export function LogoReveal() {
  const ready = useIntroDone();
  const section = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: section, offset: ["start start", "end start"] });
  const recede = useTransform(scrollYProgress, [0, 1], [1, 0.86]);
  const fade = useTransform(scrollYProgress, [0, 0.7], [1, 0]);
  const lift = useTransform(scrollYProgress, [0, 1], [0, -80]);

  const show = (delay: number, y = 16) => ({
    initial: { opacity: 0, y, filter: "blur(8px)" },
    animate: ready ? { opacity: 1, y: 0, filter: "blur(0px)" } : undefined,
    transition: { duration: 1, delay, ease },
  });

  return (
    <section
      ref={section}
      id="top"
      aria-label="Q-CRYPT"
      className="relative flex min-h-[100svh] items-center justify-center overflow-hidden"
    >
      <div className="absolute inset-0 [mask-image:radial-gradient(ellipse_75%_70%_at_50%_45%,#000_40%,transparent_85%)]">
        <DriftField />
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-b from-transparent to-bg" />

      <motion.div style={{ scale: recede, opacity: fade, y: lift }} className="relative flex flex-col items-center px-4 text-center">
        {/* Logo with its glow */}
        <div className="relative grid place-items-center">
          <motion.div
            aria-hidden
            className="ambient absolute h-[340px] w-[340px] rounded-full blur-2xl sm:h-[440px] sm:w-[440px]"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={ready ? { opacity: [0, 1, 0.8], scale: [0.6, 1.05, 1] } : undefined}
            transition={{ duration: 2.2, ease, times: [0, 0.6, 1] }}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.72, filter: "blur(14px)" }}
            animate={ready ? { opacity: 1, scale: 1, filter: "blur(0px)" } : undefined}
            transition={{ duration: 1.3, ease }}
            className="relative"
          >
            {ready && <QMark size={148} animate delay={0.1} className="text-fg drop-shadow-[0_8px_40px_color-mix(in_srgb,var(--accent)_35%,transparent)]" />}
            {!ready && <span className="block h-[148px] w-[148px]" />}
          </motion.div>
        </div>

        {/* Name: staggered letters */}
        <h1
          aria-label="Q-CRYPT"
          className="mt-10 flex text-[clamp(3.25rem,11vw,7.5rem)] font-semibold leading-none tracking-[-0.055em]"
        >
          {NAME.split("").map((ch, i) => (
            <span key={i} aria-hidden className="inline-block overflow-hidden pb-[0.08em]">
              <motion.span
                className={`inline-block ${ch === "-" ? "text-highlight" : "text-gradient"}`}
                initial={{ y: "105%", opacity: 0 }}
                animate={ready ? { y: "0%", opacity: 1 } : undefined}
                transition={{ duration: 0.9, delay: 0.55 + i * 0.06, ease }}
              >
                {ch}
              </motion.span>
            </span>
          ))}
        </h1>

        {/* Tagline */}
        <motion.p {...show(1.15)} className="mt-6 text-lg font-medium tracking-tight text-fg sm:text-2xl">
          Secure your pixels.{" "}
          <span className="font-serif text-[1.15em] font-normal italic tracking-[-0.01em] text-accent-gradient">
            Protect your privacy.
          </span>
        </motion.p>
        <motion.p {...show(1.3)} className="mt-4 max-w-md text-sm leading-relaxed text-muted sm:text-base">
          Standard authenticated encryption and k-of-n sharing for images, with a research lab that tests every claim.
        </motion.p>

        {/* Explore */}
        <motion.div {...show(1.5, 10)} className="mt-12 flex flex-col items-center gap-6">
          <a
            href="#intro"
            className="glass group flex h-11 items-center gap-2 rounded-full border border-line-strong px-6 text-sm font-medium backdrop-blur-xl transition-colors hover:border-accent"
          >
            Explore
            <ArrowDown size={15} className="text-highlight transition-transform group-hover:translate-y-0.5" />
          </a>
          <span aria-hidden className="relative block h-12 w-px overflow-hidden bg-line">
            <span className="scroll-cue absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-transparent to-highlight" />
          </span>
        </motion.div>
      </motion.div>
    </section>
  );
}
