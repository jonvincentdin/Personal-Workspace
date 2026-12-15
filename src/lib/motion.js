import { createElement } from "react";
import { MotionConfig } from "motion/react";

/**
 * Unified macOS / Apple Craft spring & easing presets.
 * Every animated control, tab indicator, sheet, and inspector shares these.
 */
export const SPRING_SNAPPY = {
  type: "spring",
  stiffness: 520,
  damping: 36,
  mass: 0.7,
};

export const SPRING_SHEET = {
  type: "spring",
  stiffness: 400,
  damping: 38,
  mass: 0.9,
};

export const FADE_FAST = {
  duration: 0.16,
  ease: [0.22, 1, 0.36, 1],
};

export const PAGE_TRANSITION = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -2 },
  transition: FADE_FAST,
};

export const INSPECTOR_VARIANTS = {
  initial: { opacity: 0, x: 18 },
  animate: { opacity: 1, x: 0, transition: SPRING_SHEET },
  exit: { opacity: 0, x: 18, transition: FADE_FAST },
};

export const SHEET_VARIANTS = {
  initial: { opacity: 0, y: 14, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1, transition: SPRING_SHEET },
  exit: { opacity: 0, y: 10, scale: 0.98, transition: FADE_FAST },
};

export const LIST_ITEM_VARIANTS = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0, transition: FADE_FAST },
  exit: { opacity: 0, height: 0, transition: FADE_FAST },
};

export function NativeMotionRoot({ children }) {
  return createElement(MotionConfig, { reducedMotion: "user" }, children);
}
