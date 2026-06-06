import { cn } from './utils';

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-md bg-[var(--bg-sunken)]',
        'before:absolute before:inset-0 before:bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.22),transparent)]',
        'before:bg-[length:200%_100%] before:animate-[horizon-shimmer_var(--dur-shimmer)_ease-in-out_infinite]',
        className
      )}
      aria-hidden="true"
    />
  );
}
