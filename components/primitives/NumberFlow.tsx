import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from './utils';

type NumberFlowFormat = 'decimal' | 'currency' | 'percent';

interface NumberFlowProps {
  value: number;
  previousValue?: number;
  format?: NumberFlowFormat;
  currency?: string;
  locale?: string;
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  animateThresholdRatio?: number;
  durationMs?: number;
  className?: string;
}

function formatValue(
  value: number,
  format: NumberFlowFormat,
  locale: string,
  currency: string,
  minimumFractionDigits: number,
  maximumFractionDigits: number
) {
  if (format === 'currency') {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits,
      maximumFractionDigits,
    }).format(value);
  }

  if (format === 'percent') {
    return new Intl.NumberFormat(locale, {
      style: 'percent',
      minimumFractionDigits,
      maximumFractionDigits,
    }).format(value);
  }

  return new Intl.NumberFormat(locale, {
    minimumFractionDigits,
    maximumFractionDigits,
  }).format(value);
}

export function NumberFlow({
  value,
  previousValue,
  format = 'decimal',
  currency = 'RUB',
  locale = 'ru-RU',
  minimumFractionDigits = 0,
  maximumFractionDigits = 2,
  animateThresholdRatio = 0.01,
  durationMs = 600,
  className,
}: NumberFlowProps) {
  const [displayValue, setDisplayValue] = useState(value);
  const lastValueRef = useRef(value);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const from = previousValue ?? lastValueRef.current;
    const to = value;
    const baseline = Math.max(Math.abs(from), 1);
    const deltaRatio = Math.abs(to - from) / baseline;

    if (deltaRatio < animateThresholdRatio || durationMs <= 0) {
      setDisplayValue(to);
      lastValueRef.current = to;
      return;
    }

    const startedAt = performance.now();

    const tick = (now: number) => {
      const elapsed = Math.min(1, (now - startedAt) / durationMs);
      // Approximation of ease-standard cubic-bezier(0.32, 0.72, 0, 1)
      const eased = 1 - Math.pow(1 - elapsed, 3);
      const next = from + (to - from) * eased;
      setDisplayValue(next);

      if (elapsed < 1) {
        frameRef.current = window.requestAnimationFrame(tick);
      } else {
        lastValueRef.current = to;
        frameRef.current = null;
      }
    };

    frameRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [animateThresholdRatio, durationMs, previousValue, value]);

  const formatted = useMemo(
    () =>
      formatValue(
        displayValue,
        format,
        locale,
        currency,
        minimumFractionDigits,
        maximumFractionDigits
      ),
    [currency, displayValue, format, locale, maximumFractionDigits, minimumFractionDigits]
  );

  return <span className={cn('tabular-nums', className)}>{formatted}</span>;
}
