import { useId, useState, useEffect } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip } from 'recharts';
import { cn } from './utils';

interface SparklinePoint {
  value: number;
  label?: string;
}

interface SparklineProps {
  data: SparklinePoint[];
  className?: string;
  stroke?: string;
  showTooltip?: boolean;
  valueFormatter?: (value: number) => string;
}

const defaultFormatter = (value: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(value);

export function Sparkline({
  data,
  className,
  stroke = 'var(--iris)',
  showTooltip = false,
  valueFormatter = defaultFormatter,
}: SparklineProps) {
  const gradientId = useId();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // Отложенный рендер для получения размеров контейнера
    const timer = setTimeout(() => setMounted(true), 10);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div
      className={cn('w-full', className)}
      style={{ width: '100%', height: 40, minHeight: 40, minWidth: 80, position: 'relative' }}
    >
      {mounted && (
        <ResponsiveContainer width="100%" height={40} minWidth={80}>
        <AreaChart data={data} margin={{ top: 4, right: 0, bottom: 4, left: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity={0.22} />
              <stop offset="100%" stopColor={stroke} stopOpacity={0} />
            </linearGradient>
          </defs>

          <Area
            type="monotone"
            dataKey="value"
            stroke={stroke}
            strokeWidth={1.5}
            fill={`url(#${gradientId})`}
            dot={false}
            activeDot={{ r: 3, strokeWidth: 1, stroke: 'var(--bg-surface)', fill: stroke }}
            isAnimationActive
            animationDuration={600}
          />

          {showTooltip ? (
            <Tooltip
              cursor={false}
              contentStyle={{
                border: '1px solid var(--border-hair)',
                borderRadius: 'var(--radius-pill)',
                background: 'var(--bg-elev)',
                color: 'var(--text-1)',
                boxShadow: 'var(--shadow-md)',
              }}
              formatter={(value: number) => [valueFormatter(Number(value)), '']}
            />
          ) : null}
        </AreaChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
