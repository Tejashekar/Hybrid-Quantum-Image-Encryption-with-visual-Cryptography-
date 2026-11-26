"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

// Light is the default look. Dark applies only when chosen explicitly
// (data-theme="dark" on <html>, persisted under "qcrypt-theme").
function readDarkTheme(): boolean {
  return document.documentElement.dataset.theme === "dark";
}

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribeTheme, readDarkTheme, () => null);

  const toggle = () => {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("qcrypt-theme", next);
    } catch {
      /* storage unavailable: theme still applies for this page view */
    }
  };

  return (
    <button
      onClick={toggle}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      className="press grid h-8 w-8 place-items-center overflow-hidden rounded-full text-muted hover:bg-subtle hover:text-fg"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {dark === null ? null : (
          <motion.span
            key={dark ? "sun" : "moon"}
            initial={{ rotate: -90, scale: 0.5, opacity: 0 }}
            animate={{ rotate: 0, scale: 1, opacity: 1 }}
            exit={{ rotate: 90, scale: 0.5, opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="grid place-items-center"
          >
            {dark ? <Sun size={15} /> : <Moon size={15} />}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}
