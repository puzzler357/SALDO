// ============================================
// Performance Utilities
// Debounce, Throttle, Memoization Helpers
// Phase 3: Performance Optimization
// ============================================

import { useRef, useEffect, useCallback, useMemo, useState, RefObject } from 'react';

/**
 * Debounce function - delays execution until after wait time
 */
export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout | null = null;

  return function executedFunction(...args: Parameters<T>) {
    const later = () => {
      timeout = null;
      func(...args);
    };

    if (timeout) {
      clearTimeout(timeout);
    }
    timeout = setTimeout(later, wait);
  };
}

/**
 * Throttle function - limits execution to once per wait time
 */
export function throttle<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let inThrottle: boolean = false;

  return function executedFunction(...args: Parameters<T>) {
    if (!inThrottle) {
      func(...args);
      inThrottle = true;
      setTimeout(() => {
        inThrottle = false;
      }, wait);
    }
  };
}

/**
 * React Hook: useDebounce
 * Debounces a value - useful for search inputs
 */
export function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);

  return debouncedValue;
}

/**
 * React Hook: useThrottle
 * Throttles a value
 */
export function useThrottle<T>(value: T, limit: number): T {
  const [throttledValue, setThrottledValue] = useState<T>(value);
  const lastRan = useRef(Date.now());

  useEffect(() => {
    const handler = setTimeout(() => {
      if (Date.now() - lastRan.current >= limit) {
        setThrottledValue(value);
        lastRan.current = Date.now();
      }
    }, limit - (Date.now() - lastRan.current));

    return () => {
      clearTimeout(handler);
    };
  }, [value, limit]);

  return throttledValue;
}

/**
 * React Hook: useDebounceCallback
 * Returns a debounced version of a callback
 */
export function useDebounceCallback<T extends (...args: any[]) => any>(
  callback: T,
  delay: number
): (...args: Parameters<T>) => void {
  const callbackRef = useRef(callback);
  const timeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  return useCallback(
    (...args: Parameters<T>) => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      timeoutRef.current = setTimeout(() => {
        callbackRef.current(...args);
      }, delay);
    },
    [delay]
  );
}

/**
 * React Hook: useThrottleCallback
 * Returns a throttled version of a callback
 */
export function useThrottleCallback<T extends (...args: any[]) => any>(
  callback: T,
  limit: number
): (...args: Parameters<T>) => void {
  const callbackRef = useRef(callback);
  const lastRan = useRef(Date.now());

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  return useCallback(
    (...args: Parameters<T>) => {
      if (Date.now() - lastRan.current >= limit) {
        callbackRef.current(...args);
        lastRan.current = Date.now();
      }
    },
    [limit]
  );
}

/**
 * Memoize expensive computations
 */
export function memoize<T extends (...args: any[]) => any>(fn: T): T {
  const cache = new Map<string, ReturnType<T>>();

  return ((...args: Parameters<T>) => {
    const key = JSON.stringify(args);
    
    if (cache.has(key)) {
      return cache.get(key)!;
    }

    const result = fn(...args);
    cache.set(key, result);
    
    // Limit cache size to prevent memory leaks
    if (cache.size > 100) {
      const firstKey = cache.keys().next().value;
      cache.delete(firstKey);
    }

    return result;
  }) as T;
}

/**
 * React Hook: useWindowSize
 * Optimized window size tracking with throttling
 */
export function useWindowSize() {
  const [size, setSize] = useState({
    width: window.innerWidth,
    height: window.innerHeight
  });

  useEffect(() => {
    const handleResize = throttle(() => {
      setSize({
        width: window.innerWidth,
        height: window.innerHeight
      });
    }, 200);

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return size;
}

/**
 * React Hook: useIntersectionObserver
 * Efficiently detect when element is visible
 * Useful for lazy loading
 */
export function useIntersectionObserver(
  ref: RefObject<Element>,
  options: IntersectionObserverInit = {}
): boolean {
  const [isIntersecting, setIsIntersecting] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsIntersecting(entry.isIntersecting);
      },
      options
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [ref, options]);

  return isIntersecting;
}

/**
 * React Hook: usePerformanceMonitor
 * Monitors component render performance
 */
export function usePerformanceMonitor(componentName: string) {
  const renderCount = useRef(0);
  const lastRenderTime = useRef(Date.now());

  useEffect(() => {
    renderCount.current++;
    const now = Date.now();
    const timeSinceLastRender = now - lastRenderTime.current;
    
    if (process.env.NODE_ENV === 'development') {
      console.log(`[Performance] ${componentName}`, {
        renderCount: renderCount.current,
        timeSinceLastRender: `${timeSinceLastRender}ms`
      });
    }

    lastRenderTime.current = now;
  });
}

/**
 * Format large numbers for display
 */
export function formatLargeNumber(num: number): string {
  if (num >= 1000000) {
    return `${(num / 1000000).toFixed(1)}M`;
  }
  if (num >= 1000) {
    return `${(num / 1000).toFixed(1)}K`;
  }
  return num.toString();
}

/**
 * Batch updates to reduce re-renders
 */
export function batchUpdates<T>(
  updates: T[],
  callback: (batch: T[]) => void,
  batchSize: number = 100
): void {
  for (let i = 0; i < updates.length; i += batchSize) {
    const batch = updates.slice(i, i + batchSize);
    setTimeout(() => callback(batch), 0);
  }
}

type PrefetchSource = 'app-idle' | 'sidebar-hover' | 'sidebar-focus';
type PrefetchSkipReason = 'constrained-network' | 'budget-exceeded' | 'role-filtered' | 'cooldown-active';

interface PrefetchSessionSummary {
  sessionId: string;
  startedAt: number;
  endedAt: number;
  totalPrefetches: number;
  totalHits: number;
  totalSkips: number;
  hitRate: number;
  sourceCounts: Record<PrefetchSource, number>;
  skipReasonCounts: Record<PrefetchSkipReason, number>;
}

interface PrefetchHistoryPoint {
  sessionId: string;
  startedAt: number;
  endedAt: number;
  totalPrefetches: number;
  hitRate: number;
}

interface AdaptiveBudgetDiagnostics {
  effectiveHitRate: number;
  rateSource: 'current' | 'historical' | 'blended';
  suggestedDelta: -1 | 0 | 1;
  budgetPressure: number;
}

interface RuntimeNetworkProfile {
  effectiveType?: string;
  isConstrained: boolean;
  hardwareThreads: number;
  deviceMemory: number;
  saveData: boolean;
  online: boolean;
}

interface RecommendedPrefetchBudgets {
  app: number;
  sidebar: number;
}

interface PrefetchBudgetExplanations {
  app: string[];
  sidebar: string[];
}

interface PrefetchMetricsStore {
  sessionId: string;
  prefetchedRoutes: Set<string>;
  hitRoutes: Set<string>;
  totalPrefetches: number;
  totalHits: number;
  totalSkips: number;
  sourceCounts: Record<PrefetchSource, number>;
  skipReasonCounts: Record<PrefetchSkipReason, number>;
  sessionStartedAt: number;
  sessionPersisted: boolean;
}

interface PrefetchMetricsSnapshot {
  sessionId: string;
  totalPrefetches: number;
  totalHits: number;
  totalSkips: number;
  hitRate: number;
  uniquePrefetchedRoutes: number;
  uniqueHitRoutes: number;
  historicalHitRate: number;
  historicalSessions: number;
  sourceCounts: Record<PrefetchSource, number>;
  skipReasonCounts: Record<PrefetchSkipReason, number>;
}

const PREFETCH_METRICS_KEY = '__saldoPrefetchMetrics';
const PREFETCH_METRICS_LISTENERS_KEY = '__saldoPrefetchMetricsListeners';
const PREFETCH_HISTORY_KEY = 'saldo-prefetch-history-v1';
const PREFETCH_HISTORY_LIMIT = 12;

const createShortSessionId = (): string => {
  const timePart = Date.now().toString(36).slice(-4);
  const randomPart = Math.random().toString(36).slice(2, 6);
  return `${timePart}${randomPart}`;
};

const createPrefetchStore = (): PrefetchMetricsStore => ({
  sessionId: createShortSessionId(),
  prefetchedRoutes: new Set<string>(),
  hitRoutes: new Set<string>(),
  totalPrefetches: 0,
  totalHits: 0,
  totalSkips: 0,
  sourceCounts: {
    'app-idle': 0,
    'sidebar-hover': 0,
    'sidebar-focus': 0,
  },
  skipReasonCounts: {
    'constrained-network': 0,
    'budget-exceeded': 0,
    'role-filtered': 0,
    'cooldown-active': 0,
  },
  sessionStartedAt: Date.now(),
  sessionPersisted: false,
});

export function getRuntimeNetworkProfile(): RuntimeNetworkProfile {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
    deviceMemory?: number;
  }).connection;
  const effectiveType = connection?.effectiveType;
  const online = navigator.onLine;
  const saveData = connection?.saveData === true;

  return {
    effectiveType,
    isConstrained:
      !online ||
      saveData ||
      effectiveType === 'slow-2g' ||
      effectiveType === '2g',
    online,
    saveData,
    hardwareThreads: navigator.hardwareConcurrency || 4,
    deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 4,
  };
}

const readPrefetchHistory = (): PrefetchSessionSummary[] => {
  try {
    const raw = localStorage.getItem(PREFETCH_HISTORY_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw) as PrefetchSessionSummary[];
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch {
    return [];
  }
};

const writePrefetchHistory = (history: PrefetchSessionSummary[]): void => {
  try {
    localStorage.setItem(PREFETCH_HISTORY_KEY, JSON.stringify(history));
  } catch {
    // Ignore quota/privacy mode failures.
  }
};

const persistCurrentPrefetchSession = (): void => {
  const store = getPrefetchStore();
  if (store.sessionPersisted) return;
  if (store.totalPrefetches === 0 && store.totalHits === 0 && store.totalSkips === 0) return;

  const summary: PrefetchSessionSummary = {
    sessionId: store.sessionId,
    startedAt: store.sessionStartedAt,
    endedAt: Date.now(),
    totalPrefetches: store.totalPrefetches,
    totalHits: store.totalHits,
    totalSkips: store.totalSkips,
    hitRate: store.totalPrefetches > 0 ? store.totalHits / store.totalPrefetches : 0,
    sourceCounts: { ...store.sourceCounts },
    skipReasonCounts: { ...store.skipReasonCounts },
  };

  const history = readPrefetchHistory();
  const nextHistory = [...history, summary].slice(-PREFETCH_HISTORY_LIMIT);
  writePrefetchHistory(nextHistory);
  store.sessionPersisted = true;
};

const getPrefetchStore = (): PrefetchMetricsStore => {
  const win = window as Window & {
    [PREFETCH_METRICS_KEY]?: PrefetchMetricsStore;
  };

  if (!win[PREFETCH_METRICS_KEY]) {
    win[PREFETCH_METRICS_KEY] = createPrefetchStore();
  }

  const listenersWin = window as Window & {
    [PREFETCH_METRICS_LISTENERS_KEY]?: boolean;
  };

  if (!listenersWin[PREFETCH_METRICS_LISTENERS_KEY]) {
    window.addEventListener('pagehide', () => {
      persistCurrentPrefetchSession();
    });
    listenersWin[PREFETCH_METRICS_LISTENERS_KEY] = true;
  }

  return win[PREFETCH_METRICS_KEY]!;
};

export function hasRouteBeenPrefetched(path: string): boolean {
  return getPrefetchStore().prefetchedRoutes.has(path);
}

export function recordRoutePrefetch(path: string, source: PrefetchSource): void {
  const store = getPrefetchStore();
  if (store.prefetchedRoutes.has(path)) return;

  store.prefetchedRoutes.add(path);
  store.totalPrefetches += 1;
  store.sourceCounts[source] += 1;
}

export function recordRoutePrefetchHit(path: string): void {
  const store = getPrefetchStore();
  if (!store.prefetchedRoutes.has(path)) return;
  if (store.hitRoutes.has(path)) return;

  store.hitRoutes.add(path);
  store.totalHits += 1;
}

export function recordPrefetchSkip(reason: PrefetchSkipReason): void {
  const store = getPrefetchStore();
  store.totalSkips += 1;
  store.skipReasonCounts[reason] += 1;
}

export function getPrefetchMetricsSnapshot(): PrefetchMetricsSnapshot {
  const store = getPrefetchStore();
  const history = readPrefetchHistory();
  const historicalPrefetches = history.reduce((sum, item) => sum + item.totalPrefetches, 0);
  const historicalHits = history.reduce((sum, item) => sum + item.totalHits, 0);

  return {
    sessionId: store.sessionId,
    totalPrefetches: store.totalPrefetches,
    totalHits: store.totalHits,
    totalSkips: store.totalSkips,
    hitRate: store.totalPrefetches > 0 ? store.totalHits / store.totalPrefetches : 0,
    uniquePrefetchedRoutes: store.prefetchedRoutes.size,
    uniqueHitRoutes: store.hitRoutes.size,
    historicalHitRate: historicalPrefetches > 0 ? historicalHits / historicalPrefetches : 0,
    historicalSessions: history.length,
    sourceCounts: { ...store.sourceCounts },
    skipReasonCounts: { ...store.skipReasonCounts },
  };
}

export function getAdaptiveBudgetDiagnostics(): AdaptiveBudgetDiagnostics {
  const snapshot = getPrefetchMetricsSnapshot();
  let effectiveHitRate = snapshot.hitRate;
  let rateSource: 'current' | 'historical' | 'blended' = 'current';

  if (snapshot.totalPrefetches < 4 && snapshot.historicalSessions > 0) {
    effectiveHitRate = snapshot.historicalHitRate;
    rateSource = 'historical';
  } else if (snapshot.totalPrefetches >= 4 && snapshot.historicalSessions > 0) {
    effectiveHitRate = snapshot.hitRate * 0.7 + snapshot.historicalHitRate * 0.3;
    rateSource = 'blended';
  }

  let suggestedDelta: -1 | 0 | 1 = 0;
  if (snapshot.totalPrefetches >= 6 && effectiveHitRate < 0.35) {
    suggestedDelta = -1;
  }

  if (snapshot.totalPrefetches >= 6 && effectiveHitRate > 0.7) {
    suggestedDelta = 1;
  }

  const budgetPressure = snapshot.skipReasonCounts['budget-exceeded'];
  if (budgetPressure >= 3 && suggestedDelta < 1) {
    suggestedDelta = (suggestedDelta + 1) as -1 | 0 | 1;
  }

  return {
    effectiveHitRate,
    rateSource,
    suggestedDelta,
    budgetPressure,
  };
}

export function getRecommendedPrefetchBudgets(role?: string): RecommendedPrefetchBudgets {
  const profile = getRuntimeNetworkProfile();
  const normalizedRole = (role || '').toLowerCase();
  const isAdmin = normalizedRole.includes('admin');

  if (profile.isConstrained) {
    return {
      app: 0,
      sidebar: 0,
    };
  }

  let appBudget = 6;
  if (profile.effectiveType === '3g') appBudget = 3;
  if (!profile.effectiveType) appBudget = 4;
  if (profile.deviceMemory <= 4 || profile.hardwareThreads <= 4) {
    appBudget = Math.max(2, appBudget - 1);
  }

  let sidebarBudget = isAdmin ? 7 : 5;
  if (profile.effectiveType === '3g') sidebarBudget = isAdmin ? 3 : 2;
  if (!profile.effectiveType) sidebarBudget = isAdmin ? 4 : 3;

  return {
    app: getAdaptivePrefetchBudget(appBudget, 2, 8),
    sidebar: getAdaptivePrefetchBudget(sidebarBudget, isAdmin ? 3 : 2, isAdmin ? 9 : 7),
  };
}

export function getPrefetchBudgetExplanations(role?: string): PrefetchBudgetExplanations {
  const profile = getRuntimeNetworkProfile();
  const diagnostics = getAdaptiveBudgetDiagnostics();
  const normalizedRole = (role || '').toLowerCase();
  const isAdmin = normalizedRole.includes('admin');
  const appReasons: string[] = [];
  const sidebarReasons: string[] = [];

  if (profile.isConstrained) {
    appReasons.push('network-constrained');
    sidebarReasons.push('network-constrained');
    return {
      app: appReasons,
      sidebar: sidebarReasons,
    };
  }

  if (profile.effectiveType === '3g') {
    appReasons.push('3g-baseline');
    sidebarReasons.push('3g-baseline');
  } else if (!profile.effectiveType) {
    appReasons.push('unknown-network');
    sidebarReasons.push('unknown-network');
  }

  if (profile.deviceMemory <= 4 || profile.hardwareThreads <= 4) {
    appReasons.push('low-device-headroom');
  }

  if (!isAdmin) {
    sidebarReasons.push('non-admin-baseline');
  }

  if (diagnostics.suggestedDelta < 0) {
    appReasons.push('telemetry-downshift');
    sidebarReasons.push('telemetry-downshift');
  } else if (diagnostics.suggestedDelta > 0) {
    appReasons.push('telemetry-upshift');
    sidebarReasons.push('telemetry-upshift');
  }

  if (diagnostics.budgetPressure >= 3) {
    appReasons.push('budget-pressure');
    sidebarReasons.push('budget-pressure');
  }

  if (appReasons.length === 0) {
    appReasons.push('default-open');
  }

  if (sidebarReasons.length === 0) {
    sidebarReasons.push('default-open');
  }

  return {
    app: appReasons,
    sidebar: sidebarReasons,
  };
}

export function getRecentPrefetchHistory(limit: number = 8): PrefetchHistoryPoint[] {
  const history = readPrefetchHistory();
  return history.slice(-Math.max(1, limit)).map((session) => ({
    sessionId: session.sessionId,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    totalPrefetches: session.totalPrefetches,
    hitRate: session.hitRate,
  }));
}

export function resetPrefetchTelemetry(clearHistory: boolean = true): void {
  const win = window as Window & {
    [PREFETCH_METRICS_KEY]?: PrefetchMetricsStore;
  };

  win[PREFETCH_METRICS_KEY] = createPrefetchStore();

  if (clearHistory) {
    try {
      localStorage.removeItem(PREFETCH_HISTORY_KEY);
    } catch {
      // Ignore storage access errors.
    }
  }
}

export function getAdaptivePrefetchBudget(baseBudget: number, minBudget: number, maxBudget: number): number {
  const diagnostics = getAdaptiveBudgetDiagnostics();
  let budget = baseBudget;

  budget += diagnostics.suggestedDelta;

  return Math.max(minBudget, Math.min(maxBudget, budget));
}

// Re-export useState for convenience
export { useState, useCallback, useMemo, useRef, useEffect };
