// ============================================
// Virtual / Data Table Component
// High-performance table for 10,000+ rows
// Phase 3: Performance Optimization
// ============================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface VirtualTableColumn<T> {
  key: string;
  header: string;
  width?: string;
  render?: (item: T, index: number) => React.ReactNode;
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
  includeInTotals?: boolean;
  editable?: boolean;
  editor?: 'text' | 'number';
  getValue?: (item: T) => unknown;
  parseValue?: (raw: string, item: T) => unknown;
}

export interface VirtualTableProps<T> {
  data: T[];
  columns: VirtualTableColumn<T>[];
  rowHeight?: number;
  overscan?: number;
  className?: string;
  onRowClick?: (item: T, index: number) => void;
  selectedId?: string | number;
  getRowId?: (item: T) => string | number;
  emptyMessage?: string;
  loading?: boolean;
  density?: 'compact' | 'regular' | 'comfortable';
  stickyHeader?: boolean;
  frozenCols?: number;
  totalsRow?: Record<string, unknown>;
  rowClassName?: (item: T, index: number) => string;
  onEdit?: (rowId: string, columnId: string, value: unknown) => void | Promise<void>;
  selection?: 'single' | 'multi';
  selectedIds?: string[];
  onSelectionChange?: (selectedIds: string[]) => void;
  onRowExpand?: (row: T) => React.ReactNode;
}

export function VirtualTable<T extends Record<string, any>>({
  data,
  columns,
  rowHeight,
  overscan = 5,
  className = '',
  onRowClick,
  selectedId,
  getRowId,
  emptyMessage = 'No data available',
  loading = false,
  density = 'regular',
  stickyHeader = true,
  frozenCols = 0,
  totalsRow,
  rowClassName,
  onEdit,
  selection,
  selectedIds,
  onSelectionChange,
  onRowExpand,
}: VirtualTableProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(600);
  const [activeCell, setActiveCell] = useState<{ rowId: string; columnKey: string } | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editedCells, setEditedCells] = useState<Record<string, number>>({});
  const [selectedRows, setSelectedRows] = useState<Record<string, true>>({});
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  const resolvedRowHeight = rowHeight ?? (density === 'compact' ? 40 : density === 'comfortable' ? 56 : 48);
  const densityPaddingY = density === 'compact' ? 'py-1.5' : density === 'comfortable' ? 'py-3' : 'py-2.5';

  const visibleRange = useMemo(() => {
    const startIndex = Math.max(0, Math.floor(scrollTop / resolvedRowHeight) - overscan);
    const endIndex = Math.min(
      data.length - 1,
      Math.ceil((scrollTop + containerHeight) / resolvedRowHeight) + overscan
    );
    return { startIndex, endIndex };
  }, [scrollTop, containerHeight, resolvedRowHeight, overscan, data.length]);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerHeight(entry.contentRect.height);
      }
    });

    resizeObserver.observe(containerRef.current);

    return () => resizeObserver.disconnect();
  }, []);

  useEffect(() => {
    if (!selection) {
      setSelectedRows({});
      return;
    }

    if (!selectedIds) {
      return;
    }

    const next: Record<string, true> = {};
    for (const id of selectedIds) {
      next[String(id)] = true;
    }
    setSelectedRows(next);
  }, [selection, selectedIds]);

  const totalHeight = data.length * resolvedRowHeight;

  const getRowIdentity = useCallback((item: T, index: number) => {
    return String(getRowId ? getRowId(item) : index);
  }, [getRowId]);

  const visibleItems = useMemo(() => {
    const items: Array<{ item: T; index: number; offset: number }> = [];

    for (let index = visibleRange.startIndex; index <= visibleRange.endIndex; index += 1) {
      if (data[index]) {
        items.push({
          item: data[index],
          index,
          offset: index * resolvedRowHeight,
        });
      }
    }

    return items;
  }, [data, resolvedRowHeight, visibleRange.endIndex, visibleRange.startIndex]);

  const expandedRow = useMemo(() => {
    if (!expandedRowId || !onRowExpand) {
      return null;
    }

    const found = data.find((item, index) => getRowIdentity(item, index) === expandedRowId);
    return found ?? null;
  }, [data, expandedRowId, getRowIdentity, onRowExpand]);

  const totalsColumnValues = useMemo(() => {
    if (!totalsRow) return null;

    return columns.map((column) => totalsRow[column.key]);
  }, [columns, totalsRow]);

  const frozenLeftOffsets = useMemo(() => {
    const offsets: number[] = [];
    let left = 0;

    for (let index = 0; index < columns.length; index += 1) {
      offsets[index] = left;

      const width = columns[index]?.width;
      const parsedWidth = typeof width === 'string' && width.endsWith('px')
        ? Number.parseInt(width, 10)
        : NaN;

      left += Number.isFinite(parsedWidth) ? parsedWidth : 160;
    }

    return offsets;
  }, [columns]);

  const editableColumnIndices = useMemo(() => {
    return columns
      .map((column, index) => (column.editable ? index : -1))
      .filter((index) => index >= 0);
  }, [columns]);

  const getCellIdentity = useCallback((rowId: string, columnKey: string) => {
    return `${rowId}::${columnKey}`;
  }, []);

  const getColumnValue = useCallback((column: VirtualTableColumn<T>, item: T) => {
    if (column.getValue) {
      return column.getValue(item);
    }

    return (item as Record<string, unknown>)[column.key];
  }, []);

  const startEdit = useCallback((rowId: string, column: VirtualTableColumn<T>, item: T) => {
    if (!column.editable || !onEdit) {
      return;
    }

    const raw = getColumnValue(column, item);
    setActiveCell({ rowId, columnKey: column.key });
    setEditDraft(raw === null || raw === undefined ? '' : String(raw));
  }, [getColumnValue, onEdit]);

  const markCellEdited = useCallback((cellId: string) => {
    const startedAt = Date.now();
    setEditedCells((prev) => ({ ...prev, [cellId]: startedAt }));

    window.setTimeout(() => {
      setEditedCells((prev) => {
        if (prev[cellId] !== startedAt) {
          return prev;
        }

        const next = { ...prev };
        delete next[cellId];
        return next;
      });
    }, 1500);
  }, []);

  const moveEditFocus = useCallback((rowId: string, currentColumnKey: string, backwards: boolean) => {
    if (editableColumnIndices.length === 0) {
      setActiveCell(null);
      setEditDraft('');
      return;
    }

    const currentIndex = columns.findIndex((column) => column.key === currentColumnKey);
    const editablePosition = editableColumnIndices.findIndex((index) => index === currentIndex);

    if (editablePosition < 0) {
      setActiveCell(null);
      setEditDraft('');
      return;
    }

    const nextEditablePosition = backwards ? editablePosition - 1 : editablePosition + 1;
    if (nextEditablePosition < 0 || nextEditablePosition >= editableColumnIndices.length) {
      setActiveCell(null);
      setEditDraft('');
      return;
    }

    const nextColumn = columns[editableColumnIndices[nextEditablePosition]];
    setActiveCell({ rowId, columnKey: nextColumn.key });
  }, [columns, editableColumnIndices]);

  const commitEdit = useCallback(async (rowId: string, column: VirtualTableColumn<T>, item: T, options?: { move?: 'next' | 'prev' }) => {
    if (!onEdit) {
      return;
    }

    const trimmed = editDraft.trim();
    let nextValue: unknown;

    if (column.parseValue) {
      nextValue = column.parseValue(trimmed, item);
    } else if (column.editor === 'number') {
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed)) {
        setActiveCell(null);
        setEditDraft('');
        return;
      }
      nextValue = parsed;
    } else {
      nextValue = trimmed;
    }

    await onEdit(String(rowId), column.key, nextValue);
    markCellEdited(getCellIdentity(String(rowId), column.key));

    if (options?.move === 'next') {
      moveEditFocus(String(rowId), column.key, false);
      return;
    }

    if (options?.move === 'prev') {
      moveEditFocus(String(rowId), column.key, true);
      return;
    }

    setActiveCell(null);
    setEditDraft('');
  }, [editDraft, getCellIdentity, markCellEdited, moveEditFocus, onEdit]);

  const handleRowSelection = useCallback((rowId: string) => {
    if (!selection) {
      return;
    }

    setSelectedRows((prev) => {
      let next: Record<string, true> = {};

      if (selection === 'single') {
        next = prev[rowId] ? {} : { [rowId]: true };
      } else {
        next = { ...prev };
        if (next[rowId]) {
          delete next[rowId];
        } else {
          next[rowId] = true;
        }
      }

      onSelectionChange?.(Object.keys(next));
      return next;
    });
  }, [onSelectionChange, selection]);

  const selectedCount = useMemo(() => Object.keys(selectedRows).length, [selectedRows]);
  const editableCount = useMemo(() => columns.filter((column) => column.editable).length, [columns]);

  const handleRowExpand = useCallback((rowId: string) => {
    if (!onRowExpand) {
      return;
    }

    setExpandedRowId((prev) => (prev === rowId ? null : rowId));
  }, [onRowExpand]);

  if (loading) {
    return (
      <div className={`overflow-hidden rounded-[var(--radius-lg)] border border-[color:var(--border-hair)] bg-[color:var(--bg-surface)] ${className}`}>
        <div className="animate-pulse">
          <div className="h-12 bg-[color:var(--bg-sunken)]" />
          {Array.from({ length: 10 }).map((_, index) => (
            <div key={index} className="h-12 border-t border-[color:var(--border-hair)] bg-[color:var(--bg-surface)]" />
          ))}
        </div>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className={`rounded-[var(--radius-lg)] border border-[color:var(--border-hair)] bg-[color:var(--bg-surface)] p-12 text-center ${className}`}>
        <p className="text-[color:var(--text-2)]">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className={`flex flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[color:var(--border-hair)] bg-[color:var(--bg-surface)] ${className}`}>
      <div
        className={`flex border-b border-[color:var(--border-hair)] bg-[color:var(--bg-surface)] font-medium text-sm ${stickyHeader ? 'sticky top-0 z-20' : ''}`}
        style={{ minHeight: `${resolvedRowHeight}px` }}
      >
        {columns.map((column, columnIndex) => {
          const isFrozen = frozenCols > 0 && columnIndex < frozenCols;

          return (
          <div
            key={column.key}
            className={`flex items-center px-4 ${densityPaddingY} ${
              column.align === 'right' ? 'justify-end' :
              column.align === 'center' ? 'justify-center' :
              'justify-start'
            } ${isFrozen ? 'sticky z-30 border-r border-[color:var(--border-hair)] bg-[color:var(--bg-surface)] shadow-[6px_0_8px_-8px_rgba(15,15,20,0.2)]' : ''}`}
            style={{
              width: column.width || 'auto',
              flex: column.width ? undefined : 1,
              left: isFrozen ? `${frozenLeftOffsets[columnIndex]}px` : undefined,
            }}
          >
            <span className="text-[color:var(--text-2)]">{column.header}</span>
          </div>
          );
        })}
      </div>

      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="relative flex-1 overflow-auto"
        style={{ maxHeight: '600px', contentVisibility: 'auto' as const }}
      >
        <div style={{ height: `${totalHeight}px`, position: 'relative' }}>
          {visibleItems.map(({ item, index, offset }) => {
            const rowId = getRowIdentity(item, index);
            const isSelected = selectedId !== undefined && rowId === selectedId;
            const isSelectionActive = Boolean(selection && selectedRows[rowId]);
            const isExpanded = expandedRowId === rowId;
            const extraRowClassName = rowClassName?.(item, index) ?? '';

            return (
              <div
                key={rowId}
                className={`absolute left-0 right-0 flex border-b border-[color:var(--border-hair)] transition-colors ${
                  onRowClick ? 'cursor-pointer hover:bg-[color:var(--bg-sunken)]' : ''
                } ${isSelected || isSelectionActive ? 'bg-[color:var(--iris-soft)]' : 'bg-[color:var(--bg-surface)]'} ${isExpanded ? '-translate-y-0.5 shadow-sm' : ''} ${extraRowClassName}`}
                style={{
                  height: `${resolvedRowHeight}px`,
                  top: `${offset}px`,
                }}
                onClick={() => {
                  handleRowSelection(rowId);
                  handleRowExpand(rowId);
                  onRowClick?.(item, index);
                }}
              >
                {columns.map((column, columnIndex) => {
                  const isFrozen = frozenCols > 0 && columnIndex < frozenCols;

                  const cellId = getCellIdentity(String(rowId), column.key);
                  const isEditing = activeCell?.rowId === String(rowId) && activeCell?.columnKey === column.key;
                  const isEdited = editedCells[cellId] !== undefined;

                  return (
                  <div
                    key={column.key}
                    className={`flex items-center px-4 text-sm ${densityPaddingY} ${
                      column.align === 'right' ? 'justify-end' :
                      column.align === 'center' ? 'justify-center' :
                      'justify-start'
                    } ${isFrozen ? 'sticky z-10 border-r border-[color:var(--border-hair)] shadow-[6px_0_8px_-8px_rgba(15,15,20,0.16)]' : ''} ${isEdited ? 'bg-[color:var(--amber-soft)] transition-colors duration-[1500ms]' : ''}`}
                    style={{
                      width: column.width || 'auto',
                      flex: column.width ? undefined : 1,
                      left: isFrozen ? `${frozenLeftOffsets[columnIndex]}px` : undefined,
                      backgroundColor: isFrozen
                        ? ((isSelected || isSelectionActive) ? 'var(--iris-soft)' : 'var(--bg-surface)')
                        : undefined,
                    }}
                    onClick={(event) => {
                      if (!column.editable || !onEdit) return;
                      event.stopPropagation();
                    }}
                    onDoubleClick={(event) => {
                      if (!column.editable || !onEdit) return;
                      event.stopPropagation();
                      startEdit(String(rowId), column, item);
                    }}
                  >
                    {isEditing ? (
                      <input
                        autoFocus
                        type={column.editor === 'number' ? 'number' : 'text'}
                        value={editDraft}
                        onClick={(event) => event.stopPropagation()}
                        onChange={(event) => setEditDraft(event.target.value)}
                        onBlur={() => {
                          setActiveCell(null);
                          setEditDraft('');
                        }}
                        onKeyDown={async (event) => {
                          event.stopPropagation();

                          if (event.key === 'Enter') {
                            event.preventDefault();
                            await commitEdit(String(rowId), column, item);
                            return;
                          }

                          if (event.key === 'Escape') {
                            event.preventDefault();
                            setActiveCell(null);
                            setEditDraft('');
                            return;
                          }

                          if (event.key === 'Tab') {
                            event.preventDefault();
                            await commitEdit(String(rowId), column, item, { move: event.shiftKey ? 'prev' : 'next' });
                          }
                        }}
                        className="w-full rounded-md border border-[color:var(--iris)] bg-[color:var(--bg-surface)] px-2 py-1 text-sm outline-none ring-2 ring-[color:var(--iris-soft)]"
                      />
                    ) : (
                      column.render ? column.render(item, index) : (item as Record<string, any>)[column.key]
                    )}
                  </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {expandedRow && onRowExpand && (
        <div className="border-t border-[color:var(--border-hair)] bg-[color:var(--bg-sunken)] px-4 py-3">
          {onRowExpand(expandedRow)}
        </div>
      )}

      {totalsRow && (
        <div className="border-t border-[color:var(--border-hair)] bg-[color:var(--bg-sunken)]">
          <div className="flex font-medium text-sm" style={{ minHeight: `${resolvedRowHeight}px` }}>
            {columns.map((column, columnIndex) => {
              const isFrozen = frozenCols > 0 && columnIndex < frozenCols;

              return (
              <div
                key={column.key}
                className={`flex items-center px-4 ${
                  column.align === 'right' ? 'justify-end' :
                  column.align === 'center' ? 'justify-center' :
                  'justify-start'
                } ${isFrozen ? 'sticky z-10 border-r border-[color:var(--border-hair)] bg-[color:var(--bg-sunken)] shadow-[6px_0_8px_-8px_rgba(15,15,20,0.16)]' : ''}`}
                style={{
                  width: column.width || 'auto',
                  flex: column.width ? undefined : 1,
                  left: isFrozen ? `${frozenLeftOffsets[columnIndex]}px` : undefined,
                }}
              >
                {columnIndex === 0 ? (
                  <span className="text-[color:var(--text-2)]">Totals</span>
                ) : column.includeInTotals === false ? (
                  <span />
                ) : (
                  <span className="font-mono text-[color:var(--text-1)]">
                    {(() => {
                      const v = totalsColumnValues?.[columnIndex];
                      if (typeof v === 'number') return Math.round(v * 1000) / 1000;
                      return String(v ?? '');
                    })()}
                  </span>
                )}
              </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-[color:var(--border-hair)] bg-[color:var(--bg-surface)] px-4 py-2 text-xs text-[color:var(--text-2)]">
        <span>
          Showing {visibleRange.startIndex + 1}-{Math.min(visibleRange.endIndex + 1, data.length)} of {data.length} rows
        </span>
        <div className="flex items-center gap-4">
          {selection && (
            <span className="text-[color:var(--iris)]">
              Selected: {selectedCount}
            </span>
          )}
          {editableCount > 0 && (
            <span className="text-[color:var(--amber)]">
              Edit: Enter commit, Esc revert, Tab next
            </span>
          )}
          <span className="text-[color:var(--mint)]">
            {density === 'compact' ? 'Compact density' : density === 'comfortable' ? 'Comfortable density' : 'Regular density'}
          </span>
        </div>
      </div>
    </div>
  );
}

export default VirtualTable;

export type DataTableProps<T> = VirtualTableProps<T>;
export const DataTable = VirtualTable;
