import * as React from 'react';

export interface InspectorPanelProps {
  children?: React.ReactNode;
  title?: string;
  open?: boolean;
  onClose?: () => void;
}

export function InspectorPanel({ children, title = 'Инспектор', open = true, onClose }: InspectorPanelProps) {
  if (!open) return null;
  return (
    <aside className="w-72 min-w-[256px] max-w-[320px] bg-[var(--bg-surface)] border-l border-[var(--border-hair)] flex flex-col overflow-hidden shrink-0">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-hair)] shrink-0">
        <span className="text-xs font-semibold uppercase tracking-widest text-[var(--text-3)]">
          {title}
        </span>
        {onClose && (
          <button
            onClick={onClose}
            className="flex items-center justify-center w-6 h-6 rounded-md text-[var(--text-3)] hover:text-[var(--text-1)] hover:bg-[var(--bg-sunken)] transition-colors"
            aria-label="Закрыть"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
          </button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto">
        {children ? (
          <div className="px-4 py-3">{children}</div>
        ) : (
          <div className="flex flex-col items-center justify-center h-full py-12 px-4 text-center">
            <div className="w-10 h-10 rounded-xl bg-[var(--bg-sunken)] flex items-center justify-center mb-3">
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" className="text-[var(--text-3)]">
                <circle cx="9" cy="9" r="7" stroke="currentColor" strokeWidth="1.5"/>
                <path d="M9 8v4M9 6h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
            </div>
            <p className="text-xs text-[var(--text-3)]">Выберите запись для просмотра деталей</p>
          </div>
        )}
      </div>
    </aside>
  );
}
