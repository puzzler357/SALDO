import React from 'react';
import { Field as PrimitiveField } from './primitives';

interface FieldProps {
  label: string;
  children: React.ReactNode;
  hint?: string;
  error?: string | null;
  required?: boolean;
  className?: string;
}

export const Field: React.FC<FieldProps> = ({
  label,
  children,
  hint,
  error,
  required,
  className = '',
}) => {
  return (
    <PrimitiveField
      label={label}
      required={required}
      hint={hint}
      error={error ?? undefined}
      className={className}
    >
      {children}
    </PrimitiveField>
  );
};