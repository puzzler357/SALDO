import * as DialogPrimitive from '@radix-ui/react-dialog';
import { type ReactNode } from 'react';
import { Icon } from '../Icons';
import { cn } from './utils';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Dialog({ open, onOpenChange, title, description, children, className }: DialogProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[rgba(11,11,15,0.56)] backdrop-blur-md data-[state=closed]:animate-out data-[state=open]:animate-in" />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-[120] w-[min(94vw,520px)] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-xl)] border border-[var(--border-hair)] bg-[var(--bg-elev)] p-5 text-[var(--text-1)] shadow-glass ring-1 ring-white/10 backdrop-blur-xl',
            'data-[state=open]:animate-in data-[state=closed]:animate-out',
            'data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0',
            'data-[state=open]:zoom-in-95 data-[state=closed]:zoom-out-95',
            'duration-[var(--dur-slow)] ease-[var(--ease-emphatic)]',
            className
          )}
        >
          <DialogPrimitive.Close
            className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-2)] transition-colors hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--iris)]"
            aria-label="Close dialog"
          >
            <Icon name="close" className="h-4 w-4" />
          </DialogPrimitive.Close>

          {title ? <DialogPrimitive.Title className="pr-8 text-base font-semibold">{title}</DialogPrimitive.Title> : null}
          {description ? (
            <DialogPrimitive.Description className="mt-1 text-sm text-[var(--text-2)]">
              {description}
            </DialogPrimitive.Description>
          ) : null}

          <div className={cn('mt-4')}>{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
