import * as React from 'react';

export interface EntityListProps<T> {
  title: string;
  count: number;
  onCreate?: () => void;
  searchQuery: string;
  onSearch: (q: string) => void;
  filters?: React.ReactNode;
  children: React.ReactNode;
}

export function EntityList<T>({ title, count, onCreate, searchQuery, onSearch, filters, children }: EntityListProps<T>) {
  return (
    <aside className="w-80 min-w-[320px] max-w-[360px] bg-[var(--bg-surface)] border-r border-[var(--border-hair)] flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-hair)]">
        <div className="font-semibold text-[var(--text-1)]">{title} <span className="ml-2 text-xs bg-[var(--bg-sunken)] rounded-full px-2 py-0.5">{count}</span></div>
        {onCreate && (
          <button className="ml-2 px-2 py-1 rounded bg-[var(--mint)] text-white text-xs font-medium hover:bg-[var(--mint)]/90 transition" onClick={onCreate}>+</button>
        )}
      </div>
      <div className="px-4 py-2">
        <input
          type="text"
          value={searchQuery}
          onChange={e => onSearch(e.target.value)}
          placeholder="Поиск..."
          className="w-full px-3 py-2 rounded bg-[var(--bg-sunken)] border border-[var(--border-hair)] text-[var(--text-1)] focus:outline-none focus:ring-2 focus:ring-[var(--iris)]"
        />
        {filters && <div className="mt-2">{filters}</div>}
      </div>
      <div className="flex-1 overflow-y-auto">
        {children}
      </div>
    </aside>
  );
}
