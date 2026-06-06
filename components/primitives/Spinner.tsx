import { Loader2 } from 'lucide-react';
import { cn } from './utils';

type SpinnerSize = 'xs' | 'sm' | 'md' | 'lg';

const sizeMap: Record<SpinnerSize, string> = {
  xs: 'h-3 w-3',
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-6 w-6'
};

interface SpinnerProps {
  size?: SpinnerSize;
  className?: string;
}

export function Spinner({ size = 'sm', className }: SpinnerProps) {
  return <Loader2 className={cn('animate-spin', sizeMap[size], className)} aria-hidden="true" />;
}
