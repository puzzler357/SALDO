import { type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from './utils';

interface FieldProps {
  id?: string;
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

export function Field({ id, label, hint, error, required, className, children }: FieldProps) {
  const hintId = id ? `${id}-hint` : undefined;
  const errorId = id ? `${id}-error` : undefined;

  return (
    <div className={cn('space-y-1.5', className)}>
      {label ? (
        <label htmlFor={id} className="block text-sm font-medium text-[var(--text-1)]">
          {label}
          {required ? <span className="ml-1 text-[var(--coral)]">*</span> : null}
        </label>
      ) : null}

      {children}

      {error ? (
        <p id={errorId} className="inline-flex items-center gap-1.5 text-xs text-[var(--coral)]" role="alert">
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-[var(--text-3)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function getFieldDescribedBy(id?: string, hasHint?: boolean, hasError?: boolean) {
  if (!id) {
    return undefined;
  }

  const parts = [hasHint ? `${id}-hint` : undefined, hasError ? `${id}-error` : undefined].filter(Boolean);
  return parts.length ? parts.join(' ') : undefined;
}
