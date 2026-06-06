import * as TabsPrimitive from '@radix-ui/react-tabs';
import { motion } from 'framer-motion';
import { type ReactNode } from 'react';
import { cn } from './utils';

interface TabsProps {
  value: string;
  onValueChange: (value: string) => void;
  children: ReactNode;
  className?: string;
}

interface TabsListProps {
  children: ReactNode;
  className?: string;
}

interface TabsTriggerProps {
  value: string;
  children: ReactNode;
  className?: string;
  accentClassName?: string;
  isActive?: boolean;
}

interface TabsContentProps {
  value: string;
  children: ReactNode;
  className?: string;
}

export function Tabs({ value, onValueChange, children, className }: TabsProps) {
  return (
    <TabsPrimitive.Root value={value} onValueChange={onValueChange} className={className}>
      {children}
    </TabsPrimitive.Root>
  );
}

export function TabsList({ children, className }: TabsListProps) {
  return (
    <TabsPrimitive.List
      className={cn('flex w-full gap-2 overflow-x-auto border-b border-[var(--border-hair)] pb-1', className)}
      aria-label="Section tabs"
    >
      {children}
    </TabsPrimitive.List>
  );
}

export function TabsTrigger({ value, children, className, accentClassName, isActive }: TabsTriggerProps) {
  return (
    <TabsPrimitive.Trigger
      value={value}
      className={cn(
        'relative rounded-t-lg px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors',
        'text-[var(--text-2)] hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--iris)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)]',
        'data-[state=active]:text-[var(--text-1)]',
        className
      )}
    >
      <span className="relative z-10">{children}</span>
      {isActive ? (
        <>
          <motion.span
            layoutId="horizon-tabs-indicator"
            className={cn('absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-[var(--iris)]', accentClassName)}
            transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
          />
          <span className={cn('absolute inset-x-1 top-1/2 -translate-y-1/2 rounded-md bg-[var(--iris-soft)]', accentClassName ? 'opacity-30' : 'opacity-100')} aria-hidden="true" />
        </>
      ) : null}
    </TabsPrimitive.Trigger>
  );
}

export function TabsContent({ value, children, className }: TabsContentProps) {
  return (
    <TabsPrimitive.Content value={value} className={cn('pt-4 focus-visible:outline-none', className)}>
      {children}
    </TabsPrimitive.Content>
  );
}
