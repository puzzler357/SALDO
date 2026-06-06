import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef, type ReactNode } from 'react';
import { cn } from './utils';

const RadioGroup = RadioGroupPrimitive.Root;

const Radio = forwardRef<
  ElementRef<typeof RadioGroupPrimitive.Item>,
  ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item>
>(function Radio({ className, ...props }, ref) {
  return (
    <RadioGroupPrimitive.Item
      ref={ref}
      className={cn(
        'h-4 w-4 shrink-0 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--iris)] transition-colors',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--iris)] focus-visible:ring-4 focus-visible:ring-[color:var(--iris-soft)]',
        'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40',
        className
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator className="flex items-center justify-center">
        <div className="h-2 w-2 rounded-full bg-current" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  );
});

interface RadioFieldProps extends ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item> {
  label: ReactNode;
  description?: ReactNode;
  className?: string;
}

function RadioField({ id, label, description, className, disabled, ...props }: RadioFieldProps) {
  const descriptionId = id && description ? `${id}-description` : undefined;

  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5', disabled && 'cursor-not-allowed opacity-60', className)} htmlFor={id}>
      <Radio id={id} disabled={disabled} aria-describedby={descriptionId} {...props} />
      <span className="mt-[-1px] text-sm text-[var(--text-1)]">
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

export { RadioGroup, Radio, RadioField };
