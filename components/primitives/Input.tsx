import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from './utils';

type InputVariant = 'outline' | 'underline' | 'toolbar';

const variantClasses: Record<InputVariant, string> = {
  outline: 'rounded-[var(--radius-md)] border border-[var(--border-hair)] bg-[var(--bg-surface)] px-3',
  underline: 'rounded-none border-0 border-b border-[var(--border-hair)] bg-transparent px-0 focus:border-b-2 focus:border-[var(--iris)]',
  toolbar: 'rounded-[var(--radius-pill)] border border-transparent bg-[var(--bg-sunken)] px-3'
};

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  variant?: InputVariant;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, variant = 'underline', ...props },
  ref
) {
  return (
    <input
      ref={ref}
      className={cn(
        'h-10 w-full text-sm text-[var(--text-1)] placeholder:text-[var(--text-3)]',
        'transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[color:var(--iris-soft)]',
        'aria-[invalid=true]:border-[var(--coral)] aria-[invalid=true]:focus:border-[var(--coral)]',
        'disabled:cursor-not-allowed disabled:opacity-60',
        variantClasses[variant],
        className
      )}
      {...props}
    />
  );
});
