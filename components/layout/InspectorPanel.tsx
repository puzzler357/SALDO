import * as React from 'react';

export interface InspectorPanelProps {
  children?: React.ReactNode;
  open?: boolean;
  onClose?: () => void;
}

export function InspectorPanel({ children, open = true, onClose }: InspectorPanelProps) {
  if (!open) return null;
  return (
    <aside className="w-80 min-w-[320px] max-w-[360px] bg-[var(--bg-surface)] border-l border-[var(--border-hair)] flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-hair)]">
        <span className="font-semibold text-[var(--text-1)]">Инспектор</span>
        {onClose && (
          <button className="ml-2 px-2 py-1 rounded bg-[var(--coral)] text-white text-xs font-medium hover:bg-[var(--coral)]/90 transition" onClick={onClose}>×</button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-2">
        {children}
      </div>
    </aside>
  );
}
