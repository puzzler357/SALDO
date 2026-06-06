import * as React from 'react';

export interface DetailCanvasProps {
  children: React.ReactNode;
  toolbar?: React.ReactNode;
  breadcrumb?: React.ReactNode;
}

export function DetailCanvas({ children, toolbar, breadcrumb }: DetailCanvasProps) {
  return (
    <section className="flex-1 flex flex-col bg-[var(--bg-canvas)]">
      {breadcrumb && <div className="px-6 pt-4 pb-2">{breadcrumb}</div>}
      {toolbar && <div className="px-6 pb-2">{toolbar}</div>}
      <div className="flex-1 px-6 pb-6">{children}</div>
    </section>
  );
}
