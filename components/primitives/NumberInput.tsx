import { forwardRef, type InputHTMLAttributes } from 'react';
import { Input, type InputProps } from './Input';
import { Field, getFieldDescribedBy } from './Field';
import { cn } from './utils';

interface NumberInputProps extends Omit<InputProps, 'type'> {
  label?: string;
  hint?: string;
  error?: string;
  containerClassName?: string;
  inputClassName?: string;
}

export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(function NumberInput(
  { id, label, hint, error, required, className, containerClassName, inputClassName, ...props },
  ref
) {
  const describedBy = getFieldDescribedBy(id, Boolean(hint), Boolean(error));

  return (
    <Field id={id} label={label} hint={hint} error={error} required={required} className={containerClassName}>
      <Input
        ref={ref}
        id={id}
        type="number"
        inputMode="decimal"
        required={required}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        className={cn(className, inputClassName)}
        {...props}
      />
    </Field>
  );
});

export type { InputHTMLAttributes };
