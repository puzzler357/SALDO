import React from 'react';
import { Icon } from './Icons';
import { Input as PrimitiveInput, type InputProps as PrimitiveInputProps } from './primitives';

type InputVariant = 'underline' | 'toolbar';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  variant?: InputVariant;
  leadingIcon?: string | React.ReactNode;
  trailingContent?: React.ReactNode;
  containerClassName?: string;
  inputClassName?: string;
}

const renderAdornment = (adornment: string | React.ReactNode, className: string) => {
  if (typeof adornment === 'string') {
    return <Icon name={adornment} className={className} />;
  }

  if (React.isValidElement(adornment)) {
    return React.cloneElement(adornment as React.ReactElement<{ className?: string }>, {
      className: [className, (adornment.props as { className?: string }).className].filter(Boolean).join(' '),
    });
  }

  return adornment;
};

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    variant = 'underline',
    leadingIcon,
    trailingContent,
    containerClassName = '',
    inputClassName = '',
    className,
    ...props
  },
  ref,
) {
  const primitiveVariant: PrimitiveInputProps['variant'] = variant === 'toolbar' ? 'toolbar' : 'underline';
  const containerBase = 'flex items-center gap-3';

  return (
    <div className={[containerBase, containerClassName, className ?? ''].join(' ')}>
      {leadingIcon && <div className="shrink-0 text-[var(--text-2)]">{renderAdornment(leadingIcon, 'h-5 w-5')}</div>}
      <PrimitiveInput ref={ref} variant={primitiveVariant} className={inputClassName} {...props} />
      {trailingContent && <div className="shrink-0">{trailingContent}</div>}
    </div>
  );
});