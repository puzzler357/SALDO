import { type Transition } from 'framer-motion';
import { horizonMotion } from './tokens';

/**
 * Framer Motion transition presets aligned with Horizon design tokens.
 * Use these instead of ad-hoc transition objects to stay consistent.
 */

export const fmStandard: Transition = {
  duration: 0.22,
  ease: [0.32, 0.72, 0, 1],
};

export const fmEmphatic: Transition = {
  duration: 0.32,
  ease: [0.22, 1, 0.36, 1],
};

export const fmSnappy: Transition = {
  duration: 0.2,
  ease: [0.4, 0, 0.2, 1],
};

export const fmFast: Transition = {
  duration: 0.12,
  ease: [0.32, 0.72, 0, 1],
};

export const fmSlow: Transition = {
  duration: 0.32,
  ease: [0.22, 1, 0.36, 1],
};

/** Shimmer loop for skeletons — CSS keyframe timing */
export const shimmerDuration = parseInt(horizonMotion.durShimmer, 10);

/** Reduced-motion safe wrapper: returns 'none' transition when user prefers reduced motion */
export function withReducedMotion(
  t: Transition,
  prefersReduced: boolean
): Transition {
  if (!prefersReduced) return t;
  return {
    ...t,
    duration: 0.12,
    ease: 'linear',
  };
}

/** Page transition variant */
export const pageTransition = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 4 },
  transition: fmStandard,
};

/** Sheet/Modal enter variant */
export const sheetTransition = {
  initial: { opacity: 0, x: 8, scale: 0.98 },
  animate: { opacity: 1, x: 0, scale: 1 },
  exit: { opacity: 0, x: 4, scale: 0.99 },
  transition: fmEmphatic,
};

/** Toast enter variant */
export const toastTransition = {
  initial: { opacity: 0, y: 12, scale: 0.95 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: 8, scale: 0.98 },
  transition: { duration: 0.2, ease: 'easeOut' },
};

/** Card hover micro-interaction */
export const cardHover = {
  rest: { y: 0, boxShadow: 'var(--shadow-md)' },
  hover: { y: -2, boxShadow: 'var(--shadow-lg)' },
};

/** AI suggestion blur-in */
export const aiSuggestionTransition = {
  initial: { opacity: 0, filter: 'blur(8px)' },
  animate: { opacity: 1, filter: 'blur(0px)' },
  transition: fmSnappy,
};
