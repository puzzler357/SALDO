import { forwardRef } from 'react';
import { Field, getFieldDescribedBy } from './Field';
import { Input, type InputProps } from './Input';
import { cn } from './utils';

interface DatePickerProps extends Omit<InputProps, 'type'> {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  containerClassName?: string;
}

export const DatePicker = forwardRef<HTMLInputElement, DatePickerProps>(function DatePicker(
  { id, label, hint, error, required, className, containerClassName, ...props },
  ref
) {
  const describedBy = getFieldDescribedBy(id, Boolean(hint), Boolean(error));

  return (
    <Field id={id} label={label} hint={hint} error={error} required={required} className={containerClassName}>
      <Input
        ref={ref}
        id={id}
        type="date"
        required={required}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        className={cn('[color-scheme:light_dark]', className)}
        {...props}
      />
    </Field>
  );
});
