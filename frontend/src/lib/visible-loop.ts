/**
 * A requestAnimationFrame loop that only runs while `el` is on screen and the
 * tab is visible. Off screen it stops scheduling frames entirely (no idle
 * wake-ups), and it resumes without a time jump.
 *
 * `frame(now, dt)` receives the timestamp and the time since the previous
 * drawn frame (capped, so a resume never fast-forwards an animation).
 * Returns a cleanup function.
 */
export function visibleLoop(el: Element, frame: (now: number, dt: number) => void, maxDt = 64): () => void {
  let raf = 0;
  let running = false;
  let onScreen = false;
  let last = 0;

  const tick = (now: number) => {
    if (!running) return;
    const dt = Math.min(maxDt, now - last);
    last = now;
    frame(now, dt);
    raf = requestAnimationFrame(tick);
  };
  const sync = () => {
    const should = onScreen && !document.hidden;
    if (should && !running) {
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    } else if (!should && running) {
      running = false;
      cancelAnimationFrame(raf);
    }
  };

  const io = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    sync();
  });
  io.observe(el);
  document.addEventListener("visibilitychange", sync);

  return () => {
    running = false;
    cancelAnimationFrame(raf);
    io.disconnect();
    document.removeEventListener("visibilitychange", sync);
  };
}
