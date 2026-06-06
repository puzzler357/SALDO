import { type ReactNode } from 'react';
import { cn } from '../primitives/utils';

interface AppShellProps {
  navRail?: ReactNode;
  headerRail?: ReactNode;
  tasksDock?: ReactNode;
  children: ReactNode;
  posMode?: boolean;
}

export function AppShell({ navRail, headerRail, tasksDock, children, posMode = false }: AppShellProps) {
  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-1)] transition-colors duration-300">
      {navRail}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {headerRail}
        <main className={cn('flex-1 overflow-auto', !posMode && 'pb-20')}>{children}</main>
        {!posMode ? tasksDock : null}
      </div>
    </div>
  );
}
