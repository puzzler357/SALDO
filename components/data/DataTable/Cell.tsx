import { cn } from '../../primitives/utils';

interface CellProps {
  width?: string;
  flex?: boolean;
  align?: 'left' | 'center' | 'right';
  isFrozen?: boolean;
  frozenLeft?: number;
  isStickyHeader?: boolean;
  isEdited?: boolean;
  className?: string;
  style?: React.CSSProperties;
  onClick?: React.MouseEventHandler;
  onDoubleClick?: React.MouseEventHandler;
  children: React.ReactNode;
}

/**
 * Atomic table cell with frozen-column support, edited-glow, and alignment.
 */
export function Cell({
  width,
  flex = false,
  align = 'left',
  isFrozen = false,
  frozenLeft,
  isStickyHeader = false,
  isEdited = false,
  className,
  style,
  onClick,
  onDoubleClick,
  children,
}: CellProps) {
  return (
    <div
      className={cn(
        'flex items-center px-4 text-sm',
        align === 'right' && 'justify-end',
        align === 'center' && 'justify-center',
        align === 'left' && 'justify-start',
        isFrozen &&
          cn(
            'sticky border-r border-[var(--border-hair)]',
            isStickyHeader
              ? 'z-30 shadow-[6px_0_8px_-8px_rgba(15,15,20,0.2)]'
              : 'z-10 shadow-[6px_0_8px_-8px_rgba(15,15,20,0.16)]'
          ),
        isEdited &&
          'bg-[var(--amber-soft)] transition-colors duration-[1500ms]',
        className
      )}
      style={{
        width: width || (flex ? undefined : 'auto'),
        flex: !width && flex ? 1 : undefined,
        left: isFrozen && frozenLeft !== undefined ? `${frozenLeft}px` : undefined,
        ...style,
      }}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
    >
      {children}
    </div>
  );
}
