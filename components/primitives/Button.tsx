import { Slot } from '@radix-ui/react-slot';
import { type ButtonHTMLAttributes, type ReactNode } from 'react';
import { KbdHint } from './KbdHint';
import { Spinner } from './Spinner';
import { cn } from './utils';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive' | 'ai';
type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

const sizeClasses: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-xs',
  sm: 'h-8 px-3 text-sm',
  md: 'h-9 px-4 text-sm',
  lg: 'h-11 px-5 text-base'
};

const variantClasses: Record<ButtonVariant, string> = {
  primary: 'bg-[var(--iris)] text-white hover:brightness-95',
  secondary: 'border border-[var(--border-hair)] bg-[var(--bg-surface)] text-[var(--text-1)] hover:bg-[var(--bg-sunken)]',
  ghost: 'bg-transparent text-[var(--text-2)] hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]',
  destructive: 'bg-[var(--coral)] text-white hover:brightness-95',
  ai: 'bg-[var(--plum)] text-white hover:brightness-95'
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  asChild?: boolean;
  icon?: ReactNode;
  iconPosition?: 'left' | 'right';
  fullWidth?: boolean;
  kbd?: string;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  asChild = false,
  icon,
  iconPosition = 'left',
  fullWidth = false,
  kbd,
  className,
  leftIcon,
  rightIcon,
  children,
  disabled,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  const resolvedLeftIcon = leftIcon ?? (iconPosition === 'left' ? icon : undefined);
  const resolvedRightIcon = rightIcon ?? (iconPosition === 'right' ? icon : undefined);
  const isDisabled = disabled || loading;

  return (
    <Comp
      className={cn(
        'inline-flex select-none items-center justify-center gap-2 rounded-[var(--radius-md)] font-medium transition',
        'active:scale-[0.98] active:duration-75',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--iris)]',
        'focus-visible:ring-4 focus-visible:ring-[color:var(--iris-soft)]',
        'disabled:pointer-events-none disabled:opacity-40',
        fullWidth && 'w-full',
        sizeClasses[size],
        variantClasses[variant],
        className
      )}
      aria-busy={loading ? 'true' : undefined}
      aria-disabled={isDisabled ? 'true' : undefined}
      disabled={isDisabled}
      {...props}
    >
      {loading ? <Spinner size="sm" /> : resolvedLeftIcon}
      {children}
      {resolvedRightIcon}
      {kbd ? <KbdHint keys={[kbd]} className="ml-1" /> : null}
    </Comp>
  );
}

interface IconButtonProps extends Omit<ButtonProps, 'children' | 'leftIcon' | 'rightIcon'> {
  icon: ReactNode;
  label: string;
}

export function IconButton({ icon, label, className, size = 'sm', ...props }: IconButtonProps) {
  const squareSize = size === 'xs' ? 'h-7 w-7' : size === 'sm' ? 'h-8 w-8' : size === 'md' ? 'h-9 w-9' : 'h-11 w-11';

  return (
    <Button
      size={size}
      className={cn('px-0', squareSize, className)}
      aria-label={label}
      title={label}
      {...props}
    >
      {icon}
    </Button>
  );
}
