import { useCallback, useEffect, useState } from 'react';

interface UseTransientTaskCueOptions {
  visibleMs?: number;
  exitLeadMs?: number;
}

export const useTransientTaskCue = (options: UseTransientTaskCueOptions = {}) => {
  const { visibleMs = 5000, exitLeadMs = 300 } = options;
  const [isVisible, setIsVisible] = useState(false);
  const [isExiting, setIsExiting] = useState(false);

  const trigger = useCallback(() => {
    setIsExiting(false);
    setIsVisible(true);
  }, []);

  useEffect(() => {
    if (!isVisible) return;

    const safeExitLead = Math.min(Math.max(exitLeadMs, 0), visibleMs);
    const exitAt = Math.max(0, visibleMs - safeExitLead);

    const exitTimeoutId = window.setTimeout(() => setIsExiting(true), exitAt);
    const hideTimeoutId = window.setTimeout(() => {
      setIsVisible(false);
      setIsExiting(false);
    }, visibleMs);

    return () => {
      window.clearTimeout(exitTimeoutId);
      window.clearTimeout(hideTimeoutId);
    };
  }, [exitLeadMs, isVisible, visibleMs]);

  return {
    isVisible,
    isExiting,
    trigger,
  };
};
