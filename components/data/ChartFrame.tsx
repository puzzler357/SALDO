import { type ReactNode } from 'react';
import { ResponsiveContainer } from 'recharts';
import { Card, CardHeader, CardTitle, CardContent } from '../primitives/Card';
import { cn } from '../primitives/utils';

/**
 * Shared Horizon chart theme values applied via Recharts props.
 * Use these as defaults in every chart to keep visuals consistent.
 */
export const HORIZON_CHART_THEME = {
  strokeWidth: 1.5,
  gridStroke: 'var(--border-hair)',
  gridStrokeDasharray: '2 4',
  gridOpacity: 0.08,
  dotRadius: 4,
  dotStrokeWidth: 1,
  areaGradientStart: 0.22,
  areaGradientEnd: 0,
} as const;

interface ChartFrameProps {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  className?: string;
  /** Aspect ratio for ResponsiveContainer, e.g. 16/9 */
  aspect?: number;
  actions?: ReactNode;
}

export function ChartFrame({
  title,
  subtitle,
  children,
  className,
  aspect = 2,
  actions,
}: ChartFrameProps) {
  return (
    <Card surface="surface-1" className={cn('overflow-hidden pb-2', className)}>
      {title ? (
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle>{title}</CardTitle>
              {subtitle ? (
                <p className="mt-0.5 text-xs text-[var(--text-3)]">{subtitle}</p>
              ) : null}
            </div>
            {actions}
          </div>
        </CardHeader>
      ) : null}
      <CardContent className="flex-1">
        <ResponsiveContainer width="100%" aspect={aspect}>
          {children as React.ReactElement}
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
