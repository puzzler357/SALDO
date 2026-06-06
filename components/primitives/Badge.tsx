import { type HTMLAttributes } from 'react';
import { cn } from './utils';

type BadgeVariant = 'default' | 'success' | 'warning' | 'error' | 'info' | 'ai' | 'outline';

const badgeClasses: Record<BadgeVariant, string> = {
  default: 'bg-[var(--bg-sunken)] text-[var(--text-2)] border border-transparent',
  success: 'bg-[var(--mint-soft)] text-[var(--mint)] border border-transparent',
  warning: 'bg-[var(--amber-soft)] text-[var(--amber)] border border-transparent',
  error: 'bg-[var(--coral-soft)] text-[var(--coral)] border border-transparent',
  info: 'bg-[var(--iris-soft)] text-[var(--iris)] border border-transparent',
  ai: 'bg-[var(--plum-soft)] text-[var(--plum)] border border-transparent',
  outline: 'bg-transparent text-[var(--text-2)] border border-[var(--border-hair)]',
};

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({ variant = 'default', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em]',
        badgeClasses[variant],
        className
      )}
      {...props}
    />
  );
}
