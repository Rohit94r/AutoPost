"use client";
import { MotionConfig } from "motion/react";

/** Every motion animation respects the user's reduced-motion setting. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
