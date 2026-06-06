import * as ToastPrimitive from '@radix-ui/react-toast';
import { Icon } from '../Icons';
import { cn } from './utils';

const ToastProvider = ToastPrimitive.Provider;
const ToastViewport = ToastPrimitive.Viewport;

type ToastTone = 'info' | 'success' | 'warning' | 'error';

const toneBorderClass: Record<ToastTone, string> = {
  info: 'border-[color:var(--iris)]/30',
  success: 'border-[color:var(--mint)]/30',
  warning: 'border-[color:var(--amber)]/30',
  error: 'border-[color:var(--coral)]/30',
};

const toneProgressClass: Record<ToastTone, string> = {
  info: 'bg-[color:var(--iris)]',
  success: 'bg-[color:var(--mint)]',
  warning: 'bg-[color:var(--amber)]',
  error: 'bg-[color:var(--coral)]',
};

interface ToastProps extends Omit<ToastPrimitive.ToastProps, 'type'> {
  tone?: ToastTone;
  progress?: number;
}

function Toast({ tone = 'info', progress, className, children, ...props }: ToastProps) {
  return (
    <ToastPrimitive.Root
      className={cn(
        'group relative w-[min(420px,calc(100vw-2rem))] overflow-hidden rounded-full border bg-[color:var(--bg-elev)] px-4 py-3 text-[color:var(--text-1)] shadow-glass backdrop-blur-2xl backdrop-saturate-150',
        'data-[state=open]:animate-in data-[state=closed]:animate-out',
        'data-[state=open]:slide-in-from-bottom-3 data-[state=closed]:slide-out-to-right-2',
        'data-[swipe=move]:translate-x-[var(--radix-toast-swipe-move-x)] data-[swipe=cancel]:translate-x-0 data-[swipe=end]:translate-x-[var(--radix-toast-swipe-end-x)]',
        'duration-[var(--dur-base)] ease-[var(--ease-standard)]',
        toneBorderClass[tone],
        className
      )}
      {...props}
    >
      {children}
      {typeof progress === 'number' ? (
        <div className="absolute inset-x-0 bottom-0 h-1 bg-[color:var(--border-hair)]/30" aria-hidden="true">
          <div
            className={cn('h-full origin-left transition-transform duration-75 ease-linear', toneProgressClass[tone])}
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, progress))})` }}
          />
        </div>
      ) : null}
    </ToastPrimitive.Root>
  );
}

function ToastTitle({ className, ...props }: ToastPrimitive.ToastTitleProps) {
  return <ToastPrimitive.Title className={cn('text-sm font-medium text-[color:var(--text-1)]', className)} {...props} />;
}

function ToastDescription({ className, ...props }: ToastPrimitive.ToastDescriptionProps) {
  return <ToastPrimitive.Description className={cn('text-xs text-[color:var(--text-2)]', className)} {...props} />;
}

function ToastAction({ className, ...props }: ToastPrimitive.ToastActionProps) {
  return (
    <ToastPrimitive.Action
      className={cn(
        'rounded-full border border-[color:var(--border-hair)] bg-[color:var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[color:var(--text-2)]',
        'opacity-0 transition-opacity duration-[var(--dur-fast)] group-hover:opacity-100 focus-visible:opacity-100 hover:text-[color:var(--text-1)]',
        className
      )}
      {...props}
    />
  );
}

function ToastClose({ className, ...props }: ToastPrimitive.ToastCloseProps) {
  return (
    <ToastPrimitive.Close
      className={cn(
        'rounded-full p-2 text-[color:var(--text-3)] transition-colors hover:bg-[color:var(--bg-surface)] hover:text-[color:var(--text-1)]',
        'focus-visible:bg-[color:var(--bg-surface)] focus-visible:text-[color:var(--text-1)]',
        className
      )}
      aria-label="Dismiss notification"
      {...props}
    >
      <Icon name="close" className="h-4 w-4" />
    </ToastPrimitive.Close>
  );
}

export { ToastProvider, ToastViewport, Toast, ToastTitle, ToastDescription, ToastAction, ToastClose };
