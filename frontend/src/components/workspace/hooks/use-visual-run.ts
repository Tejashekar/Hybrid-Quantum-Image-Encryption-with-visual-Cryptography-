"use client";

/**
 * Animation orchestration for one encrypt/decrypt request: which visual is
 * playing, when it has settled, and how long the request has been in flight.
 * It knows nothing about cryptography. Views call `begin` before a request and
 * `finish` with the request's real outcome; the visual only follows that.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { Label } from "@/lib/api";
import type { CanvasRun } from "../crypto-canvas";

/** One encrypt/decrypt request, as the page observed it. */
export type Activity = {
  id: number;
  mode: "encrypt" | "decrypt";
  status: "working" | "success" | "error";
  startedAt: number;
  finishedAt?: number;
  label?: Label;
  threshold?: [number, number] | null;
  shares?: number[];
  error?: string;
};

/** Live elapsed time while a request is in flight (a real measurement, not a progress estimate). */
function useElapsed(activity: Activity | null) {
  const [now, setNow] = useState(0);
  const working = activity?.status === "working";
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => setNow(performance.now()), 50);
    return () => clearInterval(t);
  }, [working]);
  if (!activity) return 0;
  const end = activity.finishedAt ?? (working ? Math.max(now, activity.startedAt) : activity.startedAt);
  return Math.max(0, end - activity.startedAt);
}

/** Bring the visualizer into view (below the sticky header and toolbar) when an operation starts. */
export function focusStage() {
  const top = 124; // sticky nav + studio toolbar
  const go = (behavior: ScrollBehavior) => {
    const el = document.querySelector<HTMLElement>("#app [data-stage]");
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top >= top - 8 && r.bottom <= window.innerHeight + 8) return;
    window.scrollTo({ top: window.scrollY + r.top - top, behavior });
  };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Wait a frame for layout (e.g. a dismissed error notice), then correct once
  // more in case a layout change interrupted the smooth scroll.
  requestAnimationFrame(() => go(reduce ? "instant" : "smooth"));
  setTimeout(() => go("instant"), 520);
}

export function useVisualRun() {
  const [activity, setActivity] = useState<Activity | null>(null);
  const [run, setRun] = useState<CanvasRun | null>(null);
  const [settledId, setSettledId] = useState<number | null>(null);
  const seq = useRef(0);

  /** Start the visual for a request. Returns the id to pass to `finish`. */
  const begin = useCallback((mode: Activity["mode"], from: string | null, extra: Partial<Activity> = {}) => {
    const id = ++seq.current;
    setActivity({ id, mode, status: "working", startedAt: performance.now(), ...extra });
    setRun({ id, mode, from, to: null, status: "working" });
    focusStage();
    return id;
  }, []);

  /** Report the request's real outcome: `to` is the server's image on success, null on failure. */
  const finish = useCallback((id: number, to: string | null, error?: string) => {
    const status = to ? "success" : "error";
    setActivity((a) => (a && a.id === id ? { ...a, status, finishedAt: performance.now(), error } : a));
    setRun((r) => (r && r.id === id ? { ...r, status, to } : r));
  }, []);

  /** Called by the visualization when its last frame is drawn. */
  const settle = useCallback((id: number) => setSettledId(id), []);
  const reset = useCallback(() => setActivity(null), []);

  const settled = activity !== null && settledId === activity.id;
  return {
    activity,
    run,
    settledId,
    running: run !== null && settledId !== run.id,
    settled,
    freshSuccess: activity?.status === "success" && settled,
    elapsed: useElapsed(activity),
    begin,
    finish,
    settle,
    reset,
  };
}

export type VisualRun = ReturnType<typeof useVisualRun>;
