import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getAdaptiveBudgetDiagnostics, getPrefetchBudgetExplanations, getPrefetchMetricsSnapshot, getRecentPrefetchHistory, getRecommendedPrefetchBudgets, getRuntimeNetworkProfile, resetPrefetchTelemetry } from '../utils/performance';

const ADAPTIVE_PANEL_STATE_KEY = 'saldo-prefetch-panel-adaptive-open';
const ENVIRONMENT_PANEL_STATE_KEY = 'saldo-prefetch-panel-environment-open';
const APP_NAME = __APP_NAME__;
const APP_VERSION = __APP_VERSION__;
const APP_MODE = import.meta.env.MODE;
const APP_BASE_URL = import.meta.env.BASE_URL;
const APP_IS_DEV = import.meta.env.DEV;

const readPanelState = (key: string, fallback: boolean): boolean => {
  try {
    const raw = localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return fallback;
  } catch {
    return fallback;
  }
};

interface PrefetchMetricsPanelProps {
  className?: string;
}

export const PrefetchMetricsPanel: React.FC<PrefetchMetricsPanelProps> = ({ className = '' }) => {
  const { user } = useAuth();
  const [metrics, setMetrics] = useState(() => getPrefetchMetricsSnapshot());
  const [history, setHistory] = useState(() => getRecentPrefetchHistory(8));
  const [adaptive, setAdaptive] = useState(() => getAdaptiveBudgetDiagnostics());
  const [budgets, setBudgets] = useState(() => getRecommendedPrefetchBudgets(user?.role));
  const [budgetWhy, setBudgetWhy] = useState(() => getPrefetchBudgetExplanations(user?.role));
  const [profile, setProfile] = useState(() => getRuntimeNetworkProfile());
  const [adaptiveOpen, setAdaptiveOpen] = useState(() => readPanelState(ADAPTIVE_PANEL_STATE_KEY, false));
  const [environmentOpen, setEnvironmentOpen] = useState(() => readPanelState(ENVIRONMENT_PANEL_STATE_KEY, false));
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'error'>('idle');
  const [jsonCopyState, setJsonCopyState] = useState<'idle' | 'done' | 'error'>('idle');
  const [sidCopyState, setSidCopyState] = useState<'idle' | 'done' | 'error'>('idle');
  const [runtimeCopyState, setRuntimeCopyState] = useState<'idle' | 'done' | 'error'>('idle');

  useEffect(() => {
    const update = () => {
      setMetrics(getPrefetchMetricsSnapshot());
      setHistory(getRecentPrefetchHistory(8));
      setAdaptive(getAdaptiveBudgetDiagnostics());
      setBudgets(getRecommendedPrefetchBudgets(user?.role));
      setBudgetWhy(getPrefetchBudgetExplanations(user?.role));
      setProfile(getRuntimeNetworkProfile());
    };
    update();

    const id = window.setInterval(update, 3000);
    return () => window.clearInterval(id);
  }, [user?.role]);

  useEffect(() => {
    try {
      localStorage.setItem(ADAPTIVE_PANEL_STATE_KEY, String(adaptiveOpen));
    } catch {
      // Ignore storage access errors.
    }
  }, [adaptiveOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(ENVIRONMENT_PANEL_STATE_KEY, String(environmentOpen));
    } catch {
      // Ignore storage access errors.
    }
  }, [environmentOpen]);

  const hitRatePercent = (metrics.hitRate * 100).toFixed(0);
  const historicalHitPercent = (metrics.historicalHitRate * 100).toFixed(0);

  const handleResetSession = () => {
    resetPrefetchTelemetry(false);
    setMetrics(getPrefetchMetricsSnapshot());
    setHistory(getRecentPrefetchHistory(8));
    setAdaptive(getAdaptiveBudgetDiagnostics());
    setBudgets(getRecommendedPrefetchBudgets(user?.role));
    setBudgetWhy(getPrefetchBudgetExplanations(user?.role));
    setProfile(getRuntimeNetworkProfile());
  };

  const handleResetAll = () => {
    resetPrefetchTelemetry(true);
    setMetrics(getPrefetchMetricsSnapshot());
    setHistory(getRecentPrefetchHistory(8));
    setAdaptive(getAdaptiveBudgetDiagnostics());
    setBudgets(getRecommendedPrefetchBudgets(user?.role));
    setBudgetWhy(getPrefetchBudgetExplanations(user?.role));
    setProfile(getRuntimeNetworkProfile());
  };

  const adaptiveDeltaLabel = adaptive.suggestedDelta > 0 ? `+${adaptive.suggestedDelta}` : `${adaptive.suggestedDelta}`;
  const adaptiveRatePercent = (adaptive.effectiveHitRate * 100).toFixed(0);
  const areDetailsExpanded = adaptiveOpen || environmentOpen;

  const handleToggleAll = () => {
    const nextValue = !areDetailsExpanded;
    setAdaptiveOpen(nextValue);
    setEnvironmentOpen(nextValue);
  };

  const buildCompactSnapshot = () => {
    const timestamp = new Date().toISOString();

    return [
      `app=${APP_NAME}@${APP_VERSION}`,
      `runtime=${APP_MODE}:${APP_IS_DEV ? 'dev' : 'prod'}:${APP_BASE_URL}`,
      `sid=${metrics.sessionId}`,
      `ts=${timestamp}`,
      `hit=${hitRatePercent}%`,
      `hist=${historicalHitPercent}%/${metrics.historicalSessions}`,
      `adapt=${adaptiveDeltaLabel}@${adaptiveRatePercent}%:${adaptive.rateSource}:p${adaptive.budgetPressure}`,
      `budget=app${budgets.app}/side${budgets.sidebar}`,
      `whyApp=${budgetWhy.app.join('|')}`,
      `whySide=${budgetWhy.sidebar.join('|')}`,
      `net=${profile.online ? 'online' : 'offline'}:${profile.saveData ? 'save-data' : 'normal'}:${profile.effectiveType || 'unknown'}`,
      `dev=mem${profile.deviceMemory}:thr${profile.hardwareThreads}:${profile.isConstrained ? 'constrained' : 'open'}`,
      `src=idle${metrics.sourceCounts['app-idle']}:hover${metrics.sourceCounts['sidebar-hover']}:focus${metrics.sourceCounts['sidebar-focus']}`,
      `skip=net${metrics.skipReasonCounts['constrained-network']}:role${metrics.skipReasonCounts['role-filtered']}:budget${metrics.skipReasonCounts['budget-exceeded']}:cool${metrics.skipReasonCounts['cooldown-active']}`,
    ].join(' ; ');
  };

  const buildJsonSnapshot = () => {
    const timestamp = new Date().toISOString();

    return JSON.stringify(
      {
        app: {
          name: APP_NAME,
          version: APP_VERSION,
        },
        runtime: {
          mode: APP_MODE,
          baseUrl: APP_BASE_URL,
          isDev: APP_IS_DEV,
        },
        sessionId: metrics.sessionId,
        timestamp,
        metrics,
        adaptive,
        budgets,
        budgetWhy,
        profile,
        history,
        userRole: user?.role || null,
      },
      null,
      2
    );
  };

  const handleCopySnapshot = async () => {
    const snapshot = buildCompactSnapshot();

    try {
      await navigator.clipboard.writeText(snapshot);
      setCopyState('done');
    } catch {
      setCopyState('error');
    }
  };

  const handleCopyJsonSnapshot = async () => {
    const snapshot = buildJsonSnapshot();

    try {
      await navigator.clipboard.writeText(snapshot);
      setJsonCopyState('done');
    } catch {
      setJsonCopyState('error');
    }
  };

  useEffect(() => {
    if (copyState === 'idle') return;

    const id = window.setTimeout(() => setCopyState('idle'), 1600);
    return () => window.clearTimeout(id);
  }, [copyState]);

  useEffect(() => {
    if (jsonCopyState === 'idle') return;

    const id = window.setTimeout(() => setJsonCopyState('idle'), 1600);
    return () => window.clearTimeout(id);
  }, [jsonCopyState]);

  useEffect(() => {
    if (sidCopyState === 'idle') return;

    const id = window.setTimeout(() => setSidCopyState('idle'), 1600);
    return () => window.clearTimeout(id);
  }, [sidCopyState]);

  useEffect(() => {
    if (runtimeCopyState === 'idle') return;

    const id = window.setTimeout(() => setRuntimeCopyState('idle'), 1600);
    return () => window.clearTimeout(id);
  }, [runtimeCopyState]);

  const handleCopySessionId = async () => {
    try {
      await navigator.clipboard.writeText(metrics.sessionId);
      setSidCopyState('done');
    } catch {
      setSidCopyState('error');
    }
  };

  const handleCopyRuntime = async () => {
    const runtimeSnapshot = [
      `runtime=${APP_MODE}:${APP_IS_DEV ? 'dev' : 'prod'}:${APP_BASE_URL}`,
      `app=${APP_NAME}@${APP_VERSION}`,
      `sid=${metrics.sessionId}`,
    ].join(' ; ');

    try {
      await navigator.clipboard.writeText(runtimeSnapshot);
      setRuntimeCopyState('done');
    } catch {
      setRuntimeCopyState('error');
    }
  };

  return (
    <div
      className={`no-print rounded-xl border border-[var(--border-hair)] bg-[color:rgba(10,16,35,0.88)] px-3 py-2 text-xs text-[var(--text-2)] shadow-[0_14px_32px_rgba(8,11,28,0.35)] backdrop-blur ${className}`}
      role="status"
      aria-label="Prefetch telemetry"
    >
      <div className="mb-1 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-mono tracking-wide text-[var(--text-1)]">
          <span>PREFETCH</span>
          <span className="rounded border border-[var(--border-hair)] px-1 py-0.5 text-[9px] text-[var(--text-3)]" title={`Telemetry session ${metrics.sessionId}`}>
            sid {metrics.sessionId}
          </span>
          <span className="rounded border border-[var(--border-hair)] px-1 py-0.5 text-[9px] text-[var(--text-3)]" title={`Runtime mode ${APP_MODE}`}>
            {APP_MODE}
          </span>
          <span className="rounded border border-[var(--border-hair)] px-1 py-0.5 text-[9px] text-[var(--text-3)]" title={`Application version ${APP_VERSION}`}>
            v {APP_VERSION}
          </span>
          <span className="rounded border border-[var(--border-hair)] px-1 py-0.5 text-[9px] text-[var(--text-3)]" title={`Base URL ${APP_BASE_URL}`}>
            base {APP_BASE_URL}
          </span>
          <button
            type="button"
            onClick={() => {
              void handleCopySessionId();
            }}
            className="rounded border border-[var(--border-hair)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--text-2)] transition-colors hover:border-[var(--iris)] hover:text-[var(--text-1)]"
            aria-label="Copy telemetry session id"
            title="Copy session id"
          >
            {sidCopyState === 'done' ? 'sid-ok' : sidCopyState === 'error' ? 'sid-x' : 'sid'}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[var(--mint)]">{hitRatePercent}% hit</span>
          <button
            type="button"
            onClick={() => {
              void handleCopySnapshot();
            }}
            className="rounded border border-[var(--border-hair)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--text-2)] transition-colors hover:border-[var(--iris)] hover:text-[var(--text-1)]"
            aria-label="Copy prefetch telemetry snapshot"
            title="Copy telemetry snapshot"
          >
            {copyState === 'done' ? 'copied' : copyState === 'error' ? 'retry' : 'copy'}
          </button>
          <button
            type="button"
            onClick={() => {
              void handleCopyJsonSnapshot();
            }}
            className="rounded border border-[var(--border-hair)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--text-2)] transition-colors hover:border-[var(--iris)] hover:text-[var(--text-1)]"
            aria-label="Copy prefetch telemetry snapshot as JSON"
            title="Copy telemetry snapshot as JSON"
          >
            {jsonCopyState === 'done' ? 'json-ok' : jsonCopyState === 'error' ? 'json-x' : 'json'}
          </button>
          <button
            type="button"
            onClick={() => {
              void handleCopyRuntime();
            }}
            className="rounded border border-[var(--border-hair)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--text-2)] transition-colors hover:border-[var(--iris)] hover:text-[var(--text-1)]"
            aria-label="Copy runtime context snapshot"
            title="Copy runtime context"
          >
            {runtimeCopyState === 'done' ? 'rt-ok' : runtimeCopyState === 'error' ? 'rt-x' : 'rt'}
          </button>
          <button
            type="button"
            onClick={handleToggleAll}
            className="rounded border border-[var(--border-hair)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--text-2)] transition-colors hover:border-[var(--iris)] hover:text-[var(--text-1)]"
            aria-label={areDetailsExpanded ? 'Collapse all prefetch detail sections' : 'Expand all prefetch detail sections'}
            title={areDetailsExpanded ? 'Collapse all details' : 'Expand all details'}
          >
            all
          </button>
          <button
            type="button"
            onClick={handleResetSession}
            className="rounded border border-[var(--border-hair)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--text-2)] transition-colors hover:border-[var(--iris)] hover:text-[var(--text-1)]"
            aria-label="Reset current prefetch session"
            title="Reset current session"
          >
            sess
          </button>
          <button
            type="button"
            onClick={handleResetAll}
            className="rounded border border-[var(--border-hair)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--text-2)] transition-colors hover:border-[var(--iris)] hover:text-[var(--text-1)]"
            aria-label="Reset all prefetch telemetry including history"
            title="Reset session and history"
          >
            all
          </button>
        </div>
      </div>

      <div className="mt-2 grid gap-2 font-mono text-[10px]">
        <section className="rounded-lg border border-[var(--border-hair)]/70 bg-[color:rgba(255,255,255,0.02)] p-2">
          <div className="mb-1 text-[9px] uppercase tracking-wider text-[var(--text-3)]">Metrics</div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <div className="text-[var(--text-3)]">prefetch</div>
              <div className="text-[var(--text-1)]">{metrics.totalPrefetches}</div>
            </div>
            <div>
              <div className="text-[var(--text-3)]">hits</div>
              <div className="text-[var(--text-1)]">{metrics.totalHits}</div>
            </div>
            <div>
              <div className="text-[var(--text-3)]">skip</div>
              <div className="text-[var(--text-1)]">{metrics.totalSkips}</div>
            </div>
          </div>
          <div className="mt-2 text-[var(--text-3)]">hist: {historicalHitPercent}% over {metrics.historicalSessions} sessions</div>
          <div className="mt-1 flex items-end gap-1">
            {history.length > 0 ? (
              history.map((point, idx) => {
                const height = Math.max(2, Math.round(point.hitRate * 18));
                const barClass =
                  point.hitRate >= 0.7
                    ? 'bg-[var(--mint)]/85'
                    : point.hitRate >= 0.4
                      ? 'bg-[var(--iris)]/80'
                      : 'bg-[var(--coral)]/85';

                return (
                  <div
                    key={`${point.endedAt}-${idx}`}
                    className={`w-1.5 rounded-sm ${barClass}`}
                    style={{ height: `${height}px` }}
                    title={`Session ${idx + 1} [${point.sessionId}]: ${(point.hitRate * 100).toFixed(0)}% (${point.totalPrefetches} prefetches)`}
                  />
                );
              })
            ) : (
              <span className="text-[9px] text-[var(--text-3)]/80">No session history yet</span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-2 text-[9px] text-[var(--text-3)]">
            <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-sm bg-[var(--coral)]/85" />&lt;40%</span>
            <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-sm bg-[var(--iris)]/80" />40-69%</span>
            <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-sm bg-[var(--mint)]/85" />70%+</span>
          </div>
        </section>

        <section className="rounded-lg border border-[var(--border-hair)]/70 bg-[color:rgba(255,255,255,0.02)] p-2 text-[var(--text-3)]">
          <button
            type="button"
            onClick={() => setAdaptiveOpen((value) => !value)}
            className="flex w-full items-center justify-between text-left"
            aria-expanded={adaptiveOpen}
          >
            <span className="text-[9px] uppercase tracking-wider text-[var(--text-3)]">Adaptive</span>
            <span className="text-[var(--text-2)]">{adaptiveOpen ? '−' : '+'}</span>
          </button>
          <div className="mt-1">adapt: Δ {adaptiveDeltaLabel} ({adaptiveRatePercent}% {adaptive.rateSource}, pressure {adaptive.budgetPressure})</div>
          <div>budget: app {budgets.app} / side {budgets.sidebar}</div>
          {adaptiveOpen && (
            <>
              <div>why app: {budgetWhy.app.join(', ')}</div>
              <div>why side: {budgetWhy.sidebar.join(', ')}</div>
              <div className="mt-1">src: idle {metrics.sourceCounts['app-idle']} / hover {metrics.sourceCounts['sidebar-hover']} / focus {metrics.sourceCounts['sidebar-focus']}</div>
              <div>skip: net {metrics.skipReasonCounts['constrained-network']} / role {metrics.skipReasonCounts['role-filtered']} / budget {metrics.skipReasonCounts['budget-exceeded']} / cool {metrics.skipReasonCounts['cooldown-active']}</div>
            </>
          )}
        </section>

        <section className="rounded-lg border border-[var(--border-hair)]/70 bg-[color:rgba(255,255,255,0.02)] p-2 text-[var(--text-3)]">
          <button
            type="button"
            onClick={() => setEnvironmentOpen((value) => !value)}
            className="flex w-full items-center justify-between text-left"
            aria-expanded={environmentOpen}
          >
            <span className="text-[9px] uppercase tracking-wider text-[var(--text-3)]">Environment</span>
            <span className="text-[var(--text-2)]">{environmentOpen ? '−' : '+'}</span>
          </button>
          <div className="mt-1">net: {profile.online ? 'online' : 'offline'} / {profile.saveData ? 'save-data' : 'normal'} / {profile.effectiveType || 'unknown'}</div>
          {environmentOpen && (
            <>
              <div>dev: mem {profile.deviceMemory} / thr {profile.hardwareThreads} / {profile.isConstrained ? 'constrained' : 'open'}</div>
              <div>app: {APP_MODE} / {APP_IS_DEV ? 'dev' : 'prod'} / {APP_BASE_URL}</div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
