import { useCallback, useRef } from 'react';

export type SwipeDirection = 'left' | 'right';

interface SwipeActionConfig {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  threshold?: number; // px, default 60
}

/**
 * Minimal swipe detection for mobile card actions.
 * For advanced gestures see @use-gesture/react — this hook
 * is a thin wrapper for basic swipe-left / swipe-right actions.
 */
export function useSwipeActions<El extends HTMLElement>({
  onSwipeLeft,
  onSwipeRight,
  threshold = 60,
}: SwipeActionConfig) {
  const startX = useRef(0);
  const startY = useRef(0);

  const onTouchStart = useCallback((e: React.TouchEvent<El>) => {
    startX.current = e.touches[0].clientX;
    startY.current = e.touches[0].clientY;
  }, []);

  const onTouchEnd = useCallback(
    (e: React.TouchEvent<El>) => {
      const dx = e.changedTouches[0].clientX - startX.current;
      const dy = e.changedTouches[0].clientY - startY.current;

      // Only fire if horizontal swipe dominates vertical
      if (Math.abs(dx) < Math.abs(dy)) return;
      if (Math.abs(dx) < threshold) return;

      if (dx > 0 && onSwipeRight) onSwipeRight();
      if (dx < 0 && onSwipeLeft) onSwipeLeft();
    },
    [onSwipeLeft, onSwipeRight, threshold]
  );

  return { onTouchStart, onTouchEnd };
}

/**
 * use-gesture/react bindings factory.
 * Use this when the app already imports @use-gesture/react elsewhere —
 * it returns drag bindings suitable for @use-gesture's useDrag.
 */
export function useSwipeActionCallbacks({
  onSwipeLeft,
  onSwipeRight,
}: Omit<SwipeActionConfig, 'threshold'>) {
  return {
    onSwipeLeft: onSwipeLeft ?? (() => {}),
    onSwipeRight: onSwipeRight ?? (() => {}),
  };
}
