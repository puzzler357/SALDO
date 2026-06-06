import { type HTMLAttributes } from 'react';
import { cn } from './utils';

type StatusTone = 'neutral' | 'success' | 'warning' | 'error' | 'info' | 'ai';

const toneClasses: Record<StatusTone, string> = {
  neutral: 'text-[var(--text-2)]',
  success: 'text-[var(--mint)]',
  warning: 'text-[var(--amber)]',
  error: 'text-[var(--coral)]',
  info: 'text-[var(--iris)]',
  ai: 'text-[var(--plum)]',
};

const dotClasses: Record<StatusTone, string> = {
  neutral: 'bg-[var(--text-3)]',
  success: 'bg-[var(--mint)]',
  warning: 'bg-[var(--amber)]',
  error: 'bg-[var(--coral)]',
  info: 'bg-[var(--iris)]',
  ai: 'bg-[var(--plum)]',
};

interface StatusProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: StatusTone;
  withDot?: boolean;
}

export function Status({ tone = 'neutral', withDot = true, className, children, ...props }: StatusProps) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', toneClasses[tone], className)} {...props}>
      {withDot ? <span className={cn('h-1.5 w-1.5 rounded-full', dotClasses[tone])} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
