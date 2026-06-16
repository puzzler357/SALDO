import { type HTMLAttributes, type CSSProperties } from 'react';
import { cn } from '../primitives/utils';

interface BentoGridProps extends HTMLAttributes<HTMLDivElement> {
  cols?: number;
  gap?: number;
}

export function BentoGrid({ cols = 12, gap = 3, className, children, style, ...props }: BentoGridProps) {
  return (
    <div
      className={cn('grid', className)}
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gap: `${gap * 4}px`,
        ...style,
      }}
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
  style,
  ...props
}: BentoCellProps) {
  // Use inline style — dynamic col-span-N isn't picked up by Tailwind JIT
  const cellStyle: CSSProperties = {
    gridColumn: `span ${span} / span ${span}`,
    minWidth: 0,
    ...style,
  };

  return (
    <div className={cn(className)} style={cellStyle} {...props}>
      {children}
    </div>
  );
}
