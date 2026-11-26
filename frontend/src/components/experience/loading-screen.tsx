"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "framer-motion";
import { QMark } from "./logo";
import { ParticleSphere } from "./particle-sphere";

const INTRO_EVENT = "qcrypt:intro-done";

// Long enough for the sphere to assemble on a fast load; short enough not to feel staged.
const MIN_VISIBLE_MS = 1200;
// Never hold the page hostage to a slow font CDN or an offline API.
const MAX_WAIT_MS = 4000;
const REVEAL_MS = 450;
const EXIT_MS = 750;

/* --------------------------- Shared intro state --------------------------- */

function introDone(): boolean {
  return document.documentElement.dataset.intro !== "playing";
}
function subscribeIntro(cb: () => void) {
  window.addEventListener(INTRO_EVENT, cb);
  return () => window.removeEventListener(INTRO_EVENT, cb);
}
/** True once the intro has finished (or was skipped / never played). */
export function useIntroDone(): boolean {
  return useSyncExternalStore(subscribeIntro, introDone, () => false);
}

function finishIntro() {
  try {
    sessionStorage.setItem("qcrypt-intro", "1");
  } catch {
    /* storage unavailable: intro may replay on reload */
  }
  // "done" (not "seen"): the boot-time CSS hide only applies to "seen", so the
  // overlay can keep fading out while the page underneath animates in.
  document.documentElement.dataset.intro = "done";
  window.dispatchEvent(new Event(INTRO_EVENT));
}

/* ------------------------------- Real tasks ------------------------------- */

type TaskState = "pending" | "done" | "warn";
type Tasks = { ui: TaskState; fonts: TaskState; api: TaskState };

const TASK_LABELS: { key: keyof Tasks; label: string; warn?: string }[] = [
  { key: "ui", label: "Interface" },
  { key: "fonts", label: "Typography" },
  { key: "api", label: "Research API", warn: "API offline" },
];

/* --------------------------------- Intro ---------------------------------- */

type Phase = "load" | "reveal" | "exit";

export function LoadingScreen() {
  const done = useIntroDone();
  const [phase, setPhase] = useState<Phase>("load");
  const [tasks, setTasks] = useState<Tasks>({ ui: "pending", fonts: "pending", api: "pending" });
  const [gone, setGone] = useState(false);
  const timers = useRef<number[]>([]);
  const exiting = useRef(false);

  const exit = useCallback(() => {
    if (exiting.current) return;
    exiting.current = true;
    timers.current.forEach(clearTimeout);
    setPhase("exit");
    finishIntro(); // unlock scroll and start the hero's entrance under the fading overlay
    timers.current.push(window.setTimeout(() => setGone(true), EXIT_MS));
  }, []);

  useEffect(() => {
    if (introDone()) return;
    const mark = (key: keyof Tasks, state: TaskState) => setTasks((t) => ({ ...t, [key]: state }));
    const started = performance.now();

    // 1. Interface: this effect running means React has hydrated the page.
    const ui = Promise.resolve().then(() => mark("ui", "done"));

    // 2. Typography: the web fonts the page is set in.
    const fonts = (document.fonts?.ready ?? Promise.resolve()).then(() => mark("fonts", "done"));

    // 3. Research API: the Flask backend the studio talks to. Offline is reported, not hidden.
    const ctrl = new AbortController();
    const apiTimeout = window.setTimeout(() => ctrl.abort(), 3000);
    const api = fetch("/api/state", { credentials: "include", signal: ctrl.signal })
      .then((r) => mark("api", r.ok ? "done" : "warn"))
      .catch(() => mark("api", "warn"))
      .finally(() => clearTimeout(apiTimeout));

    let cancelled = false;
    const cap = new Promise((r) => timers.current.push(window.setTimeout(r, MAX_WAIT_MS)));
    void Promise.race([Promise.all([ui, fonts, api]), cap]).then(() => {
      if (cancelled) return;
      const wait = Math.max(0, MIN_VISIBLE_MS - (performance.now() - started));
      timers.current.push(
        window.setTimeout(() => {
          setPhase("reveal");
          timers.current.push(window.setTimeout(exit, REVEAL_MS));
        }, wait),
      );
    });

    const t = timers.current;
    return () => {
      cancelled = true;
      ctrl.abort();
      t.forEach(clearTimeout);
    };
  }, [exit]);

  useEffect(() => {
    if (done) return;
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && exit();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [done, exit]);

  if (gone || (done && phase !== "exit")) return null;

  const finished = TASK_LABELS.filter(({ key }) => tasks[key] !== "pending").length;
  const ready = phase !== "load";

  return (
    <motion.div
      className={`intro-overlay fixed inset-0 ${phase === "exit" ? "pointer-events-none" : ""} z-[100] flex flex-col items-center justify-center overflow-hidden bg-bg`}
      initial={false}
      animate={{ opacity: phase === "exit" ? 0 : 1 }}
      transition={{ duration: EXIT_MS / 1000, ease: [0.4, 0, 0.2, 1] }}
      role="status"
      aria-live="polite"
      aria-label={ready ? "Q-CRYPT ready" : "Loading Q-CRYPT"}
    >
      {/* 1. Background: radial glow fades in */}
      <motion.div
        aria-hidden
        className="ambient pointer-events-none absolute left-1/2 top-1/2 h-[640px] w-[640px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
        initial={{ opacity: 0 }}
        animate={{ opacity: ready ? 0.9 : 0.55 }}
        transition={{ duration: 1.2 }}
      />

      {/* 2. Particles assemble into the lattice sphere; 3. the mark appears at its centre */}
      <div className="relative h-[min(420px,70vw)] w-[min(420px,70vw)]">
        <ParticleSphere exiting={phase === "exit"} className="absolute inset-0 h-full w-full" />
        <motion.div
          className="absolute inset-0 grid place-items-center"
          initial={{ opacity: 0, scale: 0.85, filter: "blur(6px)" }}
          animate={{ opacity: 1, scale: phase === "exit" ? 1.08 : 1, filter: "blur(0px)" }}
          transition={{ delay: phase === "load" ? 0.25 : 0, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        >
          <span className="grid h-20 w-20 place-items-center rounded-2xl border border-line bg-bg/70 backdrop-blur-md">
            <QMark size={48} animate delay={0.2} className="text-fg" />
          </span>
        </motion.div>
      </div>

      {/* Branding */}
      <motion.div
        className="relative mt-2 text-center"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3, duration: 0.8 }}
      >
        <p className="text-2xl font-semibold tracking-[-0.03em]">
          Q<span className="text-highlight">-</span>CRYPT
        </p>
        <p className="mt-1 text-xs text-muted">Image encryption & threshold sharing</p>
      </motion.div>

      {/* 4. Progress: one segment per real startup check, no percentages */}
      <motion.div
        className="relative mt-8 w-64"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.45, duration: 0.6 }}
      >
        <div className="grid grid-cols-3 gap-1.5" aria-hidden>
          {TASK_LABELS.map(({ key }) => (
            <span key={key} className="relative h-[2px] overflow-hidden rounded-full bg-line">
              <span
                className={`absolute inset-0 origin-left rounded-full transition-transform duration-500 ease-out ${
                  tasks[key] === "warn" ? "bg-warn" : "bg-accent"
                }`}
                style={{ transform: `scaleX(${tasks[key] === "pending" ? 0 : 1})` }}
              />
            </span>
          ))}
        </div>
        <ul className="mt-3 grid grid-cols-3 gap-1.5 font-mono text-[10px] text-muted">
          {TASK_LABELS.map(({ key, label, warn }) => (
            <li key={key} className="truncate">
              <span className={tasks[key] === "done" ? "text-fg" : tasks[key] === "warn" ? "text-warn" : ""}>
                {tasks[key] === "warn" && warn ? warn : label}
              </span>
            </li>
          ))}
        </ul>
        <span className="sr-only">
          {finished} of {TASK_LABELS.length} startup checks complete
        </span>
      </motion.div>

      <button
        onClick={exit}
        className="absolute bottom-6 right-6 rounded-full border border-line px-3 py-1.5 font-mono text-[11px] text-muted transition-colors hover:border-line-strong hover:text-fg"
      >
        Skip · Esc
      </button>
    </motion.div>
  );
}
