import { type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from './utils';

type ChipTone = 'neutral' | 'info' | 'success' | 'warning' | 'error' | 'ai';

const selectedToneClasses: Record<ChipTone, string> = {
  neutral: 'border-[var(--border-strong)] bg-[var(--bg-sunken)] text-[var(--text-1)]',
  info: 'border-[var(--iris)] bg-[var(--iris-soft)] text-[var(--iris)]',
  success: 'border-[var(--mint)] bg-[var(--mint-soft)] text-[var(--mint)]',
  warning: 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber)]',
  error: 'border-[var(--coral)] bg-[var(--coral-soft)] text-[var(--coral)]',
  ai: 'border-[var(--plum)] bg-[var(--plum-soft)] text-[var(--plum)]',
};

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  tone?: ChipTone;
  icon?: ReactNode;
}

export function Chip({ selected = false, tone = 'neutral', icon, className, children, ...props }: ChipProps) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-xs font-medium transition',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--iris)] focus-visible:ring-4 focus-visible:ring-[color:var(--iris-soft)]',
        selected
          ? selectedToneClasses[tone]
          : 'border-[var(--border-hair)] bg-[var(--bg-surface)] text-[var(--text-2)] hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]',
        'disabled:pointer-events-none disabled:opacity-40',
        className
      )}
      aria-pressed={selected}
      {...props}
    >
      {icon ? <span className="shrink-0" aria-hidden="true">{icon}</span> : null}
      <span className="truncate">{children}</span>
    </button>
  );
}
