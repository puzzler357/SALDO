import * as React from 'react';

export interface DetailCanvasProps {
  children: React.ReactNode;
  toolbar?: React.ReactNode;
  breadcrumb?: React.ReactNode;
  noPadding?: boolean;
}

export function DetailCanvas({ children, toolbar, breadcrumb, noPadding }: DetailCanvasProps) {
  return (
    <section className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[var(--bg-canvas)]">
      {breadcrumb && (
        <div className="shrink-0 px-6 pt-4 pb-1 text-xs text-[var(--text-3)]">
          {breadcrumb}
        </div>
      )}
      {toolbar && (
        <div className="shrink-0 flex items-center gap-2 px-6 py-2 border-b border-[var(--border-hair)] bg-[var(--bg-surface)]">
          {toolbar}
        </div>
      )}
      <div className={`flex-1 overflow-y-auto ${noPadding ? '' : 'px-6 py-6'}`}>
        {children}
      </div>
    </section>
  );
}
