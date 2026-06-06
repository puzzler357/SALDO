import { type HTMLAttributes } from 'react';
import { cn } from './utils';

type CardSurface = 'surface-0' | 'surface-1' | 'surface-2';

const surfaceClasses: Record<CardSurface, string> = {
  'surface-0': 'bg-transparent border-transparent shadow-none',
  'surface-1': 'border border-[var(--border-hair)] bg-[var(--bg-surface)] shadow-md',
  'surface-2': 'border border-[var(--border-hair)] bg-[var(--bg-elev)] shadow-glass ring-1 ring-white/10 backdrop-blur-xl',
};

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  surface?: CardSurface;
  interactive?: boolean;
}

export function Card({ surface = 'surface-1', interactive = false, className, ...props }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-[var(--radius-lg)] text-[var(--text-1)] transition',
        interactive && 'hover:-translate-y-0.5 hover:shadow-lg',
        surfaceClasses[surface],
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex items-start justify-between gap-3 px-4 py-3', className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('text-sm font-semibold text-[var(--text-1)]', className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-xs text-[var(--text-2)]', className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-4 pb-4', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex items-center gap-2 border-t border-[var(--border-hair)] px-4 py-3', className)} {...props} />;
}
