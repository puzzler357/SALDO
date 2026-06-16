import * as React from 'react';

export interface EntityListProps<T extends { id: string } = { id: string }> {
  title: string;
  count: number;
  onCreate?: () => void;
  searchQuery?: string;
  searchValue?: string;
  onSearch?: (q: string) => void;
  filters?: React.ReactNode | string[] | null;
  selectedFilter?: string;
  onFilter?: (f: string) => void;
  items?: T[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  density?: 'compact' | 'regular' | 'comfortable';
  renderItem?: (item: T) => React.ReactNode;
  children?: React.ReactNode;
  headerActions?: React.ReactNode;
}

export function EntityList<T extends { id: string } = { id: string }>({
  title,
  count,
  onCreate,
  searchQuery,
  searchValue,
  onSearch,
  filters,
  selectedFilter,
  onFilter,
  items,
  selectedId,
  onSelect,
  density = 'regular',
  renderItem,
  children,
  headerActions,
}: EntityListProps<T>) {
  const searchVal = searchValue ?? searchQuery ?? '';

  const itemPy =
    density === 'compact' ? 'py-2' : density === 'comfortable' ? 'py-4' : 'py-3';

  const filterTabs = Array.isArray(filters) ? (filters as string[]) : null;
  const filterNode = !Array.isArray(filters) && filters != null ? (filters as React.ReactNode) : null;

  return (
    <aside className="w-80 min-w-[288px] max-w-[360px] bg-[var(--bg-surface)] border-r border-[var(--border-hair)] flex flex-col overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-hair)] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-[var(--text-1)] truncate">{title}</span>
          <span className="text-xs bg-[var(--bg-sunken)] text-[var(--text-3)] rounded-full px-2 py-0.5 shrink-0 font-mono">
            {count}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0 ml-2">
          {headerActions}
          {onCreate && (
            <button
              onClick={onCreate}
              className="flex items-center justify-center w-7 h-7 rounded-lg bg-[var(--iris)] text-white hover:opacity-90 transition-opacity font-bold text-base leading-none"
              title="Добавить"
            >
              +
            </button>
          )}
        </div>
      </div>

      {onSearch && (
        <div className="px-3 pt-2 pb-1 shrink-0">
          <div className="relative">
            <svg
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-3)] pointer-events-none"
              fill="none" viewBox="0 0 16 16" stroke="currentColor" strokeWidth={2}
            >
              <circle cx="6.5" cy="6.5" r="4.5" />
              <path d="M10.5 10.5 14 14" strokeLinecap="round" />
            </svg>
            <input
              type="text"
              value={searchVal}
              onChange={e => onSearch(e.target.value)}
              placeholder="Поиск…"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[var(--bg-sunken)] border border-[var(--border-hair)] text-sm text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--iris)] focus:ring-1 focus:ring-[var(--iris)] transition-colors"
            />
          </div>
        </div>
      )}

      {filterTabs && onFilter && (
        <div className="flex gap-1 px-3 py-1.5 shrink-0 flex-wrap">
          {filterTabs.map(f => (
            <button
              key={f}
              onClick={() => onFilter(f)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                selectedFilter === f
                  ? 'bg-[var(--iris)] text-white'
                  : 'text-[var(--text-2)] hover:bg-[var(--bg-sunken)]'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      )}

      {filterNode && <div className="px-3 pb-1 shrink-0">{filterNode}</div>}

      <div className="flex-1 overflow-y-auto">
        {items && renderItem ? (
          items.length === 0 ? (
            <div className="py-12 text-center text-sm text-[var(--text-3)]">Нет записей</div>
          ) : (
            <ul>
              {items.map(item => (
                <li
                  key={item.id}
                  onClick={() => onSelect?.(item.id)}
                  className={`px-4 ${itemPy} cursor-pointer transition-colors border-b border-[var(--border-hair)] last:border-0 ${
                    selectedId === item.id
                      ? 'bg-[color:var(--iris)]/8 border-l-2 border-l-[var(--iris)]'
                      : 'hover:bg-[var(--bg-sunken)]'
                  }`}
                >
                  {renderItem(item)}
                </li>
              ))}
            </ul>
          )
        ) : (
          children
        )}
      </div>
    </aside>
  );
}
