import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import { Check } from 'lucide-react';
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef, type ReactNode } from 'react';
import { cn } from './utils';

const Checkbox = forwardRef<
  ElementRef<typeof CheckboxPrimitive.Root>,
  ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(function Checkbox({ className, ...props }, ref) {
  return (
    <CheckboxPrimitive.Root
      ref={ref}
      className={cn(
        'peer h-4 w-4 shrink-0 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-white transition-colors',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--iris)] focus-visible:ring-4 focus-visible:ring-[color:var(--iris-soft)]',
        'data-[state=checked]:border-[var(--iris)] data-[state=checked]:bg-[var(--iris)]',
        'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40',
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center">
        <Check className="h-3 w-3" aria-hidden="true" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
});

interface CheckboxFieldProps extends ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root> {
  label: ReactNode;
  description?: ReactNode;
  className?: string;
  labelClassName?: string;
}

function CheckboxField({
  id,
  label,
  description,
  className,
  labelClassName,
  disabled,
  ...props
}: CheckboxFieldProps) {
  const descriptionId = id && description ? `${id}-description` : undefined;

  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5', disabled && 'cursor-not-allowed opacity-60', className)} htmlFor={id}>
      <Checkbox id={id} disabled={disabled} aria-describedby={descriptionId} {...props} />
      <span className={cn('mt-[-1px] text-sm text-[var(--text-1)]', labelClassName)}>
        <span className="block">{label}</span>
        {description ? (
          <span id={descriptionId} className="mt-0.5 block text-xs text-[var(--text-2)]">
            {description}
          </span>
        ) : null}
      </span>
    </label>
  );
}

export { Checkbox, CheckboxField };
