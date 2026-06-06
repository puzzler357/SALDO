import * as Dialog from '@radix-ui/react-dialog';
import { type ReactNode } from 'react';
import { Icon } from '../Icons';
import { cn } from './utils';

type SheetSize = 'sm' | 'md' | 'lg';

const sizeClasses: Record<SheetSize, string> = {
  sm: 'max-w-[480px]',
  md: 'max-w-[640px]',
  lg: 'max-w-[880px]',
};

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: ReactNode;
  size?: SheetSize;
  hideHeader?: boolean;
  children: ReactNode;
}

export function Sheet({
  open,
  onOpenChange,
  title,
  size = 'md',
  hideHeader = false,
  children,
}: SheetProps) {
  const showHeader = Boolean(title) && !hideHeader;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgba(11,11,15,0.56)] backdrop-blur-md data-[state=closed]:animate-out data-[state=open]:animate-in" />

        <Dialog.Content
          className={cn(
            'fixed inset-y-0 right-0 z-50 flex h-full w-full flex-col overflow-hidden border-l border-[var(--border-hair)] bg-[var(--bg-elev)] shadow-glass ring-1 ring-white/10 backdrop-blur-xl',
            'data-[state=open]:animate-in data-[state=closed]:animate-out',
            'data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0',
            'data-[state=open]:slide-in-from-right-2 data-[state=closed]:slide-out-to-right-2',
            'duration-[var(--dur-slow)] ease-[var(--ease-emphatic)]',
            sizeClasses[size]
          )}
          aria-describedby={undefined}
        >
          <Dialog.Close
            className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)]/80 text-[var(--text-2)] transition-colors hover:text-[var(--text-1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--iris)] focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--bg-elev)]"
            aria-label="Close sheet"
          >
            <Icon name="close" className="h-5 w-5" />
          </Dialog.Close>

          {showHeader ? (
            <div className="flex items-center justify-between border-b border-[var(--border-hair)] px-6 py-4 pr-16">
              <Dialog.Title className="text-lg font-semibold text-[var(--text-1)]">{title}</Dialog.Title>
            </div>
          ) : null}

          <div className={cn('flex-1 overflow-y-auto px-6', showHeader ? 'py-4' : 'pb-6 pt-14')}>
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
