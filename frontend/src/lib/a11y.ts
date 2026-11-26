import type { KeyboardEvent } from "react";

/**
 * Keyboard support for an ARIA tablist (roving tabindex): Left/Right (and
 * Up/Down) move between tabs, Home/End jump to the ends. Selection follows
 * focus, as the WAI-ARIA tabs pattern allows for instant panels.
 */
export function tabListKeys<T extends string>(e: KeyboardEvent<HTMLElement>, ids: readonly T[], current: T, select: (id: T) => void) {
  const i = ids.indexOf(current);
  const next =
    e.key === "ArrowRight" || e.key === "ArrowDown"
      ? (i + 1) % ids.length
      : e.key === "ArrowLeft" || e.key === "ArrowUp"
        ? (i - 1 + ids.length) % ids.length
        : e.key === "Home"
          ? 0
          : e.key === "End"
            ? ids.length - 1
            : -1;
  if (next < 0) return;
  e.preventDefault();
  select(ids[next]);
  const tabs = e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]');
  tabs[next]?.focus();
}
