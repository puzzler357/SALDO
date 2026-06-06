import * as SwitchPrimitive from '@radix-ui/react-switch';
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef, type ReactNode } from 'react';
import { cn } from './utils';

const Switch = forwardRef<
  ElementRef<typeof SwitchPrimitive.Root>,
  ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>
>(function Switch({ className, ...props }, ref) {
  return (
    <SwitchPrimitive.Root
      ref={ref}
      className={cn(
        'peer inline-flex h-6 w-10 shrink-0 items-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-sunken)] transition-colors',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--iris)] focus-visible:ring-4 focus-visible:ring-[color:var(--iris-soft)]',
        'data-[state=checked]:border-[var(--iris)] data-[state=checked]:bg-[var(--iris)]',
        'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40',
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'pointer-events-none block h-4.5 w-4.5 rounded-full bg-[var(--bg-surface)] shadow-sm transition-transform',
          'translate-x-0.5 data-[state=checked]:translate-x-[1.1rem]'
        )}
      />
    </SwitchPrimitive.Root>
  );
});

interface SwitchFieldProps extends ComponentPropsWithoutRef<typeof SwitchPrimitive.Root> {
  label: ReactNode;
  description?: ReactNode;
  className?: string;
}

function SwitchField({ id, label, description, className, disabled, ...props }: SwitchFieldProps) {
  const descriptionId = id && description ? `${id}-description` : undefined;

  return (
    <label className={cn('flex cursor-pointer items-start justify-between gap-3', disabled && 'cursor-not-allowed opacity-60', className)} htmlFor={id}>
      <span className="text-sm text-[var(--text-1)]">
        <span className="block">{label}</span>
        {description ? (
          <span id={descriptionId} className="mt-0.5 block text-xs text-[var(--text-2)]">
            {description}
          </span>
        ) : null}
      </span>
      <Switch id={id} disabled={disabled} aria-describedby={descriptionId} {...props} />
    </label>
  );
}

export { Switch, SwitchField };
