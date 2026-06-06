import { useEffect, useRef, useState } from 'react';
import { Card, CardHeader, CardTitle } from '../primitives/Card';
import { Badge } from '../primitives/Badge';
import { Sparkline } from '../primitives/Sparkline';
import { KbdHint } from '../primitives/KbdHint';
import { cn } from '../primitives/utils';
import { horizonMotion } from '../../theme/tokens';

type KpiVariant = 'compact' | 'default' | 'expanded';
type KpiAccent = 'iris' | 'mint' | 'amber' | 'coral' | 'plum';

const accentVar = (accent: KpiAccent) => `var(--${accent})`;

interface KpiCardProps {
  label: string;
  value: string | number;
  currency?: string;
  delta?: number;
  trend?: string;
  accent?: KpiAccent;
  spark?: number[];
  variant?: KpiVariant;
  secondaryMetrics?: { label: string; value: string }[];
  className?: string;
}

function formatValue(val: string | number): string {
  if (typeof val === 'number') {
    if (Math.abs(val) >= 1_000_000) return (val / 1_000_000).toFixed(1) + 'M';
    if (Math.abs(val) >= 1_000) return (val / 1_000).toFixed(1) + 'K';
    return val.toLocaleString();
  }
  return val;
}

function useCountUp(target: string | number, enabled = true) {
  const [display, setDisplay] = useState('0');
  const rafRef = useRef<number>(0);
  const startTime = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setDisplay(formatValue(target));
      return;
    }

    const numeric = typeof target === 'number' ? target : parseFloat(target as string);
    if (isNaN(numeric)) {
      setDisplay(String(target));
      return;
    }

    const from = parseFloat(display) || 0;
    if (Math.abs(numeric - from) / Math.max(Math.abs(numeric), 1) < 0.01) {
      setDisplay(formatValue(numeric));
      return;
    }

    startTime.current = performance.now();
    const duration = 600; // ms from spec

    const animate = (now: number) => {
      const elapsed = now - startTime.current;
      const progress = Math.min(elapsed / duration, 1);
      // ease-standard: cubic-bezier(0.32, 0.72, 0, 1)
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = from + (numeric - from) * eased;
      setDisplay(formatValue(Math.round(current * 100) / 100));

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(animate);
      }
    };

    rafRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target, enabled]);

  return display;
}

export function KpiCard({
  label,
  value,
  currency = '€',
  delta,
  trend,
  accent = 'iris',
  spark,
  variant = 'default',
  secondaryMetrics,
  className,
}: KpiCardProps) {
  const displayValue = useCountUp(value);
  const positive = delta != null && delta >= 0;
  const hasDelta = delta != null;

  const isCompact = variant === 'compact';
  const isExpanded = variant === 'expanded';

  return (
    <Card
      surface="surface-1"
      interactive
      className={cn(
        'relative overflow-hidden transition-shadow',
        isCompact && 'h-24',
        isExpanded && 'min-h-[240px]',
        className
      )}
    >
      {/* Top accent bar */}
      <div
        className="absolute inset-x-0 top-0 h-0.5 rounded-t-[var(--radius-lg)] opacity-70"
        style={{ backgroundColor: accentVar(accent) }}
      />

      <CardHeader className="flex-col items-start gap-1">
        <div className="flex w-full items-center justify-between">
          <CardTitle className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-3)]">
            {label}
          </CardTitle>
          {hasDelta ? (
            <Badge
              variant={positive ? 'success' : 'error'}
              className="text-[10px]"
            >
              {positive ? '+' : ''}{delta.toFixed(1)}%
            </Badge>
          ) : null}
        </div>
      </CardHeader>

      <div className={cn('px-4', isCompact ? 'pb-2' : 'pb-3')}>
        <div className="flex items-baseline gap-1.5">
          <span
            className={cn(
              'font-semibold tabular-nums',
              isCompact ? 'text-xl' : 'text-[28px] leading-[34px]'
            )}
            style={{ color: accentVar(accent) }}
          >
            {displayValue}
          </span>
          <span className="text-sm font-medium text-[var(--text-3)]">{currency}</span>
        </div>

        {trend && !isCompact ? (
          <p className="mt-1 text-xs text-[var(--text-2)]">{trend}</p>
        ) : null}
      </div>

      {spark && !isCompact ? (
        <div className="px-2 pb-2">
          <Sparkline
            data={spark.map((v, i) => ({ label: String(i), value: v }))}
            className="h-10 w-full"
            color={accentVar(accent)}
          />
        </div>
      ) : null}

      {isExpanded && secondaryMetrics ? (
        <div className="border-t border-[var(--border-hair)] px-4 py-3">
          <div className="grid grid-cols-2 gap-2">
            {secondaryMetrics.map((m, i) => (
              <div key={i}>
                <p className="text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--text-3)]">
                  {m.label}
                </p>
                <p className="text-sm font-semibold tabular-nums text-[var(--text-1)]">
                  {m.value}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </Card>
  );
}
