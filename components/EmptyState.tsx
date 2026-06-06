import { type ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './primitives/Card';
import { Button } from './primitives/Button';
import { Skeleton } from './primitives/Skeleton';
import { cn } from './primitives/utils';

interface EmptyStateAction {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  icon?: ReactNode;
}

interface EmptyStateProps {
  title: string;
  subtitle?: string;
  actions?: EmptyStateAction[];
  skeletonPreview?: boolean;
  skeletonRows?: number;
  className?: string;
  icon?: ReactNode;
}

export function EmptyState({
  title,
  subtitle,
  actions = [],
  skeletonPreview = true,
  skeletonRows = 2,
  className,
  icon,
}: EmptyStateProps) {
  return (
    <Card surface="surface-1" className={cn('mx-auto w-full max-w-[480px]', className)}>
      <CardHeader>
        <div className="flex items-center gap-3">
          {icon ? (
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-sunken)] text-[var(--text-2)]">
              {icon}
            </div>
          ) : null}
          <div>
            <CardTitle>{title}</CardTitle>
            {subtitle ? <CardDescription className="mt-0.5">{subtitle}</CardDescription> : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {skeletonPreview ? (
          <div className="space-y-2 rounded-[var(--radius-md)] border border-dashed border-[var(--border-hair)] bg-[var(--bg-canvas)] p-4">
            {Array.from({ length: skeletonRows }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-8 w-8 rounded-lg" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-3/5 rounded" />
                  <Skeleton className="h-3 w-2/5 rounded" />
                </div>
                <Skeleton className="h-6 w-16 rounded-[var(--radius-pill)]" />
              </div>
            ))}
          </div>
        ) : null}

        {actions.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {actions.map((action, idx) => (
              <Button
                key={idx}
                variant={action.variant ?? (idx === 0 ? 'primary' : 'secondary')}
                size="sm"
                onClick={action.onClick}
                icon={action.icon}
              >
                {action.label}
              </Button>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
