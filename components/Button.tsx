import React from 'react';
import { Icon } from './Icons';
import { KbdHint } from './KbdHint';
import {
  Button as PrimitiveButton,
  IconButton as PrimitiveIconButton,
  type ButtonProps as PrimitiveButtonProps,
} from './primitives';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive' | 'ai' | 'success' | 'danger';
type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: string | React.ReactNode;
  iconPosition?: 'left' | 'right';
  loading?: boolean;
  fullWidth?: boolean;
  kbd?: string;
}

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: string | React.ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

interface ButtonGroupProps {
  children: React.ReactNode;
  className?: string;
}

const iconSizeClasses: Record<ButtonSize, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-4.5 h-4.5',
  lg: 'w-5 h-5',
};

const resolveVariant = (variant: ButtonVariant): Exclude<ButtonVariant, 'success' | 'danger'> => {
  if (variant === 'success') return 'secondary';
  if (variant === 'danger') return 'destructive';
  return variant;
};

const variantClassOverrides: Record<Exclude<ButtonVariant, 'success' | 'danger'>, string> = {
  primary: 'shadow-md',
  secondary: 'shadow-md',
  ghost: '',
  destructive: 'shadow-md',
  ai: 'shadow-md',
};

const primitiveVariantMap: Record<Exclude<ButtonVariant, 'success' | 'danger'>, PrimitiveButtonProps['variant']> = {
  primary: 'primary',
  secondary: 'secondary',
  ghost: 'ghost',
  destructive: 'destructive',
  ai: 'ai',
};

const renderIcon = (icon: string | React.ReactNode, className: string) => {
  if (typeof icon === 'string') {
    return <Icon name={icon} className={className} />;
  }

  if (React.isValidElement(icon)) {
    return React.cloneElement(icon as React.ReactElement<{ className?: string }>, {
      className: [className, (icon.props as { className?: string }).className].filter(Boolean).join(' '),
    });
  }

  return icon;
};

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  icon,
  iconPosition = 'left',
  loading = false,
  fullWidth = false,
  kbd,
  className = '',
  disabled,
  ...props
}) => {
  const resolvedVariant = resolveVariant(variant);
  const primitiveVariant = primitiveVariantMap[resolvedVariant];
  const widthClass = fullWidth ? 'w-full' : '';
  const iconClass = `${iconSizeClasses[size]} shrink-0`;
  const leftIcon = icon && iconPosition === 'left' ? renderIcon(icon, iconClass) : undefined;
  const rightIcon = icon && iconPosition === 'right' ? renderIcon(icon, iconClass) : undefined;

  return (
    <PrimitiveButton
      variant={primitiveVariant}
      size={size}
      loading={loading}
      leftIcon={leftIcon}
      rightIcon={rightIcon}
      className={[
        'select-none',
        'active:scale-[0.98] transition-transform duration-200 ease-out',
        'disabled:opacity-40',
        variantClassOverrides[resolvedVariant],
        widthClass,
        className,
      ].join(' ')}
      aria-busy={loading || undefined}
      aria-disabled={disabled || loading || undefined}
      disabled={disabled}
      {...props}
    >
      {children && <span className="truncate">{children}</span>}
      {kbd && <KbdHint value={kbd} className="ml-2" />}
    </PrimitiveButton>
  );
};

export const IconButton: React.FC<IconButtonProps> = ({
  icon,
  variant = 'ghost',
  size = 'md',
  loading = false,
  className = '',
  disabled,
  ...props
}) => {
  const resolvedVariant = resolveVariant(variant);
  const primitiveVariant = primitiveVariantMap[resolvedVariant];

  const resolvedLabel =
    props['aria-label'] ||
    (typeof props.title === 'string' ? props.title : undefined) ||
    'icon button';

  return (
    <PrimitiveIconButton
      icon={renderIcon(icon, iconSizeClasses[size])}
      label={resolvedLabel}
      variant={primitiveVariant}
      size={size}
      loading={loading}
      className={[
        'active:scale-[0.98] transition-transform duration-200 ease-out',
        'disabled:opacity-40',
        variantClassOverrides[resolvedVariant],
        className,
      ].join(' ')}
      aria-busy={loading || undefined}
      aria-disabled={disabled || loading || undefined}
      disabled={disabled}
      {...props}
    />
  );
};

export const ButtonGroup: React.FC<ButtonGroupProps> = ({ children, className = '' }) => {
  return (
    <div className={`inline-flex overflow-hidden rounded-lg border border-[var(--border-hair)] bg-[var(--bg-surface)] ${className}`}>
      {children}
    </div>
  );
};
