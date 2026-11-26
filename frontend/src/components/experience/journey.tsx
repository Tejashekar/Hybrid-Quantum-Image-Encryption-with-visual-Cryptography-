"use client";

import { useRef, type ReactNode } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowRight, PenLine } from "lucide-react";
import {
  APPROACH,
  CODEBASE,
  DEVELOPMENT,
  IDEA,
  PRODUCT,
  RESEARCH,
  VALIDATION,
  isTodo,
  type Card,
  type Copy,
  type Stat,
} from "@/content/journey";
import { ArchDiagram } from "./journey/arch-diagram";
import { NeqrChart } from "./journey/neqr-chart";
import { RequestFlow, StackVisual } from "./journey/stack-visual";
import { CHAPTERS, JourneyTimeline, JourneyTimelineMobile, useJourneyProgress } from "./journey/timeline";
import { Eyebrow, Reveal } from "./reveal";

const ease = [0.16, 1, 0.3, 1] as const;

/* ------------------------------------------------------------------ pieces */

/** Renders real copy as text, and a missing fact as a clearly marked placeholder. */
function Copyable({ copy, className = "" }: { copy: Copy; className?: string }) {
  if (!isTodo(copy)) return <p className={className}>{copy}</p>;
  return (
    <div className="rounded-2xl border border-dashed border-warn/50 bg-warn/5 px-4 py-3 text-sm leading-relaxed" data-placeholder>
      <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-warn">
        <PenLine size={13} /> Needs your input
      </p>
      <p className="mt-1.5 text-muted">{copy.todo}</p>
      <p className="mt-1.5 font-mono text-[10px] text-muted/70">Edit in frontend/src/content/journey.ts</p>
    </div>
  );
}

/** Heading whose words rise into place one after another. */
function StaggerHeading({ text, className = "" }: { text: string; className?: string }) {
  const words = text.split(" ");
  return (
    <motion.h3
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "0px 0px -15% 0px" }}
      transition={{ staggerChildren: 0.05 }}
      aria-label={text}
    >
      {words.map((w, i) => (
        <span key={i} aria-hidden className="inline-block overflow-hidden pb-[0.1em] align-bottom">
          <motion.span
            className="inline-block"
            variants={{ hidden: { y: "110%", opacity: 0 }, show: { y: "0%", opacity: 1 } }}
            transition={{ duration: 0.8, ease }}
          >
            {w}
            {i < words.length - 1 ? " " : ""}
          </motion.span>
        </span>
      ))}
    </motion.h3>
  );
}

/** A card with subtle scroll parallax and a lift on hover. */
function DepthCard({ children, depth = 14, className = "" }: { children: ReactNode; depth?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [depth, -depth]);
  return (
    <motion.div ref={ref} style={{ y }} className={className}>
      <div className="panel-edge card-interactive h-full rounded-2xl bg-subtle p-5">
        {children}
      </div>
    </motion.div>
  );
}

function CardBody({ card, index }: { card: Card; index?: number }) {
  return (
    <>
      <p className="flex items-center gap-2 text-sm font-medium">
        {index !== undefined && <span className="font-mono text-[11px] text-highlight">{String(index + 1).padStart(2, "0")}</span>}
        {card.title}
      </p>
      <Copyable copy={card.body} className="mt-2 text-sm leading-relaxed text-muted" />
      {card.source && <p className="mt-3 font-mono text-[10px] text-muted/70">↳ {card.source}</p>}
    </>
  );
}

function StatTile({ s, i }: { s: Stat; i: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.97 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      transition={{ duration: 0.7, delay: (i % 4) * 0.08, ease }}
      whileHover={{ y: -3, transition: { duration: 0.4 } }}
      className={`panel-edge flex flex-col rounded-2xl p-5 ${
        s.tone === "finding" ? "bg-warn/5" : "card-glow bg-subtle"
      }`}
    >
      <span className={`font-mono text-2xl tracking-tight sm:text-3xl ${s.tone === "finding" ? "text-warn" : "text-fg"}`}>
        {s.value}
      </span>
      <span className="mt-1.5 text-sm text-fg">{s.label}</span>
      {s.detail && <span className="mt-1 text-xs leading-relaxed text-muted">{s.detail}</span>}
      <span className="mt-auto pt-3 font-mono text-[10px] text-muted/70">↳ {s.source}</span>
    </motion.div>
  );
}

function Chapter({
  index,
  meta,
  children,
}: {
  index: number;
  meta: { when: string; title: string; headline: string; lede: string };
  children: ReactNode;
}) {
  const c = CHAPTERS[index];
  return (
    <article id={c.id} data-chapter={index} className="relative scroll-mt-28 py-20 first:pt-4 sm:py-28">
      {index > 0 && (
        <motion.span
          aria-hidden
          className="absolute left-0 right-0 top-0 h-px origin-left bg-gradient-to-r from-accent/60 via-line-strong to-transparent"
          initial={{ scaleX: 0 }}
          whileInView={{ scaleX: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 1.2, ease }}
        />
      )}
      <Reveal>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-[0.18em]">
          <span className="text-highlight">Chapter {c.n}</span>
          <span className="h-px w-6 bg-line-strong" />
          <span className="text-muted">{meta.title}</span>
          <span className="normal-case tracking-normal text-muted/70">· {meta.when}</span>
        </p>
      </Reveal>
      <StaggerHeading
        text={meta.headline}
        className="mt-5 max-w-3xl text-[clamp(1.9rem,4.2vw,3.25rem)] font-semibold leading-[1.04] tracking-[-0.035em]"
      />
      <Reveal delay={0.15}>
        <p className="mt-6 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">{meta.lede}</p>
      </Reveal>
      <div className="mt-12">{children}</div>
    </article>
  );
}

/* -------------------------------------------------------------------- main */

export function Journey() {
  const track = useRef<HTMLDivElement>(null);
  const { active, progress } = useJourneyProgress(track);

  return (
    <section id="journey" className="relative border-t border-line">
      <div aria-hidden className="bg-grid mask-radial pointer-events-none absolute inset-0 opacity-20" />
      <div className="relative mx-auto max-w-7xl px-4 pt-28 sm:px-6 sm:pt-36">
        <Reveal>
          <Eyebrow index="04">The journey</Eyebrow>
          <h2 className="max-w-4xl text-[clamp(2.25rem,5.4vw,4.25rem)] font-semibold leading-[1] tracking-[-0.04em]">
            Built it. Measured it. Broke it.{" "}
            <span className="font-serif font-normal italic tracking-[-0.01em] text-accent-gradient">Shipped it.</span>
          </h2>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted">
            A technical documentary in six chapters, from the first idea to the studio below. Every figure links to the
            file it comes from.
          </p>
        </Reveal>

        <div ref={track} className="mt-16 grid gap-10 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-16">
          <JourneyTimeline active={active} progress={progress} />
          <div className="min-w-0">
            <JourneyTimelineMobile active={active} progress={progress} />

            {/* 01 — The idea */}
            <Chapter index={0} meta={IDEA}>
              <div className="grid gap-8 lg:grid-cols-2">
                <Reveal>
                  <div className="space-y-5">
                    <p className="text-base leading-relaxed text-fg/90">{IDEA.origin}</p>
                    <Copyable copy={IDEA.motivation} />
                  </div>
                </Reveal>
                <div className="grid gap-4 sm:grid-cols-2">
                  {IDEA.challenges.map((c, i) => (
                    <DepthCard key={c.title} depth={8 + i * 4}>
                      <CardBody card={c} index={i} />
                    </DepthCard>
                  ))}
                </div>
              </div>
            </Chapter>

            {/* 02 — Research and exploration */}
            <Chapter index={1} meta={RESEARCH}>
              <div className="grid gap-8 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
                <ol className="relative space-y-6 border-l border-line pl-6">
                  {RESEARCH.threads.map((t, i) => (
                    <motion.li
                      key={t.title}
                      initial={{ opacity: 0, x: -16 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
                      transition={{ duration: 0.7, delay: i * 0.06, ease }}
                      className="relative"
                    >
                      <span aria-hidden className="absolute -left-[30px] top-1.5 h-2.5 w-2.5 rounded-full border border-accent bg-bg" />
                      <CardBody card={t} />
                    </motion.li>
                  ))}
                </ol>
                <div className="space-y-4">
                  <Reveal>
                    <NeqrChart />
                  </Reveal>
                  <DepthCard depth={10}>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-highlight">{RESEARCH.milestone.date}</p>
                    <p className="mt-2 text-sm">{RESEARCH.milestone.text}</p>
                    <p className="mt-3 text-xs text-muted">
                      Paper 1 · <span className="text-fg/90">{RESEARCH.paper1.title}</span>
                    </p>
                    <div className="mt-3">
                      <Copyable copy={RESEARCH.paper1.status} />
                    </div>
                  </DepthCard>
                </div>
              </div>
            </Chapter>

            {/* 03 — The cryptographic approach */}
            <Chapter index={2} meta={APPROACH}>
              <ArchDiagram />
              <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {APPROACH.facts.map((f, i) => (
                  <DepthCard key={f.title} depth={6 + (i % 3) * 4}>
                    <CardBody card={f} />
                  </DepthCard>
                ))}
              </div>
            </Chapter>

            {/* 04 — Development */}
            <Chapter index={3} meta={DEVELOPMENT}>
              <div className="grid gap-8 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                <StackVisual />
                <div className="space-y-4">
                  <Reveal>
                    <RequestFlow />
                  </Reveal>
                  <div className="grid grid-cols-2 gap-3">
                    {CODEBASE.map((s, i) => (
                      <StatTile key={s.label} s={s} i={i} />
                    ))}
                  </div>
                  <Reveal>
                    <Copyable copy={DEVELOPMENT.process} />
                  </Reveal>
                </div>
              </div>
            </Chapter>

            {/* 05 — Testing and validation */}
            <Chapter index={4} meta={VALIDATION}>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {VALIDATION.stats.map((s, i) => (
                  <StatTile key={s.label} s={s} i={i} />
                ))}
              </div>
              <Reveal className="mt-6">
                <div className="panel-edge rounded-2xl bg-surface p-5">
                  <p className="text-xs text-muted">
                    Paper 2 · <span className="text-fg/90">{VALIDATION.paper2.title}</span>
                  </p>
                  <div className="mt-3">
                    <Copyable copy={VALIDATION.paper2.status} />
                  </div>
                </div>
              </Reveal>
            </Chapter>

            {/* 06 — The final product */}
            <Chapter index={5} meta={PRODUCT}>
              <div className="panel-edge relative overflow-hidden rounded-3xl bg-subtle p-6 sm:p-10">
                <div aria-hidden className="ambient pointer-events-none absolute -right-24 -top-24 h-80 w-[28rem] rounded-full opacity-70 blur-3xl" />
                <ul className="relative flex flex-wrap gap-2">
                  {PRODUCT.capabilities.map((c, i) => (
                    <motion.li
                      key={c}
                      initial={{ opacity: 0, scale: 0.9 }}
                      whileInView={{ opacity: 1, scale: 1 }}
                      viewport={{ once: true }}
                      transition={{ delay: i * 0.07, duration: 0.5, ease }}
                      className="rounded-full border border-line-strong bg-surface px-3 py-1.5 text-sm"
                    >
                      {c}
                    </motion.li>
                  ))}
                </ul>
                <Reveal delay={0.2} className="relative mt-10">
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <a
                      href="#pipeline"
                      className="glass flex h-11 items-center justify-center gap-2 rounded-full border border-line-strong px-6 text-sm backdrop-blur-xl transition-colors hover:border-accent"
                    >
                      Replay the encryption demo
                    </a>
                    <a href="#app" className="btn-primary group flex h-11 items-center justify-center gap-2 rounded-full px-6 text-sm font-medium">
                      Enter the studio
                      <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
                    </a>
                  </div>
                </Reveal>
                <div className="relative mt-8">
                  <Copyable copy={PRODUCT.team} />
                </div>
              </div>
            </Chapter>
          </div>
        </div>
      </div>
    </section>
  );
}
