"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";

/**
 * One motion vocabulary for the whole site. `reducedMotion="user"` makes every
 * framer-motion animation honour the OS "reduce motion" setting (movement is
 * dropped, opacity changes stay), matching what globals.css does for CSS.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ ease: [0.16, 1, 0.3, 1] }}>
      {children}
    </MotionConfig>
  );
}
