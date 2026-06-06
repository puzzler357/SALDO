import { cn } from './utils';

interface KbdHintProps {
  keys: string[];
  className?: string;
}

export function KbdHint({ keys, className }: KbdHintProps) {
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      {keys.map((key, idx) => (
        <kbd
          key={`${key}-${idx}`}
          className="inline-flex min-w-[1.5rem] items-center justify-center rounded-md border border-[var(--border-hair)] bg-[var(--bg-sunken)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-2)]"
        >
          {key}
        </kbd>
      ))}
    </span>
  );
}
