import { type HTMLAttributes } from 'react';
import { cn } from '../primitives/utils';

interface BentoGridProps extends HTMLAttributes<HTMLDivElement> {
  cols?: 12;
  gap?: number;
}

export function BentoGrid({ cols = 12, gap = 3, className, children, ...props }: BentoGridProps) {
  return (
    <div
      className={cn(
        'grid',
        cols === 12 && 'grid-cols-12',
        className
      )}
      style={{ gap: `var(--space-${gap})` }}
      {...props}
    >
      {children}
    </div>
  );
}

interface BentoCellProps extends HTMLAttributes<HTMLDivElement> {
  span?: number;
  spanMd?: number;
  spanSm?: number;
}

export function BentoCell({
  span = 4,
  spanMd,
  spanSm,
  className,
  children,
  ...props
}: BentoCellProps) {
  const colSpan = `col-span-${spanSm || spanMd || span}`;
  const mdSpan = spanMd ? `md:col-span-${spanMd}` : undefined;
  const smSpan = spanSm ? `sm:col-span-${spanSm}` : undefined;

  return (
    <div
      className={cn(colSpan, mdSpan, smSpan, className)}
      {...props}
    >
      {children}
    </div>
  );
}
