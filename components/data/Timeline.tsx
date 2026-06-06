import { type ReactNode } from 'react';
import { cn } from '../primitives/utils';

interface TimelineEntry {
  id: string;
  date: string;
  title: string;
  description?: string;
  icon?: ReactNode;
  accent?: 'iris' | 'mint' | 'amber' | 'coral' | 'plum';
}

interface TimelineProps {
  entries: TimelineEntry[];
  className?: string;
}

const accentDot: Record<string, string> = {
  iris: 'bg-[var(--iris)]',
  mint: 'bg-[var(--mint)]',
  amber: 'bg-[var(--amber)]',
  coral: 'bg-[var(--coral)]',
  plum: 'bg-[var(--plum)]',
};

export function Timeline({ entries, className }: TimelineProps) {
  if (!entries.length) return null;

  return (
    <ol className={cn('relative ml-3 border-l border-[var(--border-hair)]', className)}>
      {entries.map((entry, idx) => (
        <li key={entry.id} className={cn('relative pb-5 pl-6', idx === entries.length - 1 && 'pb-0')}>
          <span
            className={cn(
              'absolute -left-[7px] top-1 h-3 w-3 rounded-full border-2 border-[var(--bg-surface)]',
              accentDot[entry.accent || 'iris']
            )}
          />
          <div className="flex flex-col gap-0.5">
            <time className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-3)]">
              {entry.date}
            </time>
            <span className="text-sm font-medium text-[var(--text-1)]">{entry.title}</span>
            {entry.description ? (
              <p className="text-xs text-[var(--text-2)]">{entry.description}</p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
