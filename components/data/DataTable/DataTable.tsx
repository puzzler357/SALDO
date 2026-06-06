import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cell } from './Cell';
import { useVirtualRows } from './useVirtualRows';
import { useInlineEdit } from './useInlineEdit';
import { useColumnOffsets } from './useColumnOffsets';

/** Column definition for DataTable */
export interface DataTableColumn<T> {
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

export interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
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

export function DataTable<T extends Record<string, any>>({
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
}: DataTableProps<T>) {
  const resolvedRowHeight = rowHeight ?? (density === 'compact' ? 40 : density === 'comfortable' ? 56 : 48);
  const densityPaddingY = density === 'compact' ? 'py-1.5' : density === 'comfortable' ? 'py-3' : 'py-2.5';

  // ── Virtual rows ──
  const { containerRef, handleScroll, range } = useVirtualRows({
    totalItems: data.length,
    rowHeight: resolvedRowHeight,
    overscan,
  });

  // ── Frozen column offsets ──
  const frozenLeftOffsets = useColumnOffsets(columns as DataTableColumn<T>[]);

  // ── Editable column indices ──
  const editableColumnIndices = useMemo(
    () =>
      columns
        .map((col, idx) => (col.editable ? idx : -1))
        .filter(idx => idx >= 0),
    [columns]
  );

  // ── Row identity ──
  const getRowIdentity = useCallback(
    (item: T, idx: number) => String(getRowId ? getRowId(item) : idx),
    [getRowId]
  );

  // ── Column value accessor ──
  const getColumnValue = useCallback(
    (col: DataTableColumn<T>, item: T) =>
      col.getValue ? col.getValue(item) : (item as Record<string, unknown>)[col.key],
    []
  );

  // ── Inline edit state ──
  const {
    activeCell,
    editDraft,
    setEditDraft,
    startEdit,
    commitEdit,
    cancelEdit,
    getCellId,
    isEdited,
  } = useInlineEdit<T>({
    data,
    editableColumnIndices,
    columns: columns as { key: string }[],
    onEdit,
    getColumnValue,
    getRowId: (item: T, idx: number) => getRowIdentity(item, idx),
  });

  // ── Selection state ──
  const [selectedRows, setSelectedRows] = useState<Record<string, true>>({});

  useEffect(() => {
    if (!selection) {
      setSelectedRows({});
      return;
    }
    if (!selectedIds) return;

    const next: Record<string, true> = {};
    for (const id of selectedIds) next[String(id)] = true;
    setSelectedRows(next);
  }, [selection, selectedIds]);

  const handleRowSelection = useCallback(
    (rowId: string) => {
      if (!selection) return;

      setSelectedRows(prev => {
        let next: Record<string, true> = {};
        if (selection === 'single') {
          next = prev[rowId] ? {} : { [rowId]: true };
        } else {
          next = { ...prev };
          if (next[rowId]) delete next[rowId];
          else next[rowId] = true;
        }
        onSelectionChange?.(Object.keys(next));
        return next;
      });
    },
    [onSelectionChange, selection]
  );

  // ── Expand state ──
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  const handleRowExpand = useCallback(
    (rowId: string) => {
      if (!onRowExpand) return;
      setExpandedRowId(prev => (prev === rowId ? null : rowId));
    },
    [onRowExpand]
  );

  // ── Visible items ──
  const visibleItems = useMemo(() => {
    const items: Array<{ item: T; index: number; offset: number }> = [];
    for (let i = range.startIndex; i <= range.endIndex; i++) {
      if (data[i]) items.push({ item: data[i], index: i, offset: i * resolvedRowHeight });
    }
    return items;
  }, [data, resolvedRowHeight, range.endIndex, range.startIndex]);

  // ── Expanded row content ──
  const expandedRow = useMemo(() => {
    if (!expandedRowId || !onRowExpand) return null;
    const found = data.find((item, i) => getRowIdentity(item, i) === expandedRowId);
    return found ?? null;
  }, [data, expandedRowId, getRowIdentity, onRowExpand]);

  // ── Totals values ──
  const totalsColumnValues = useMemo(() => {
    if (!totalsRow) return null;
    return columns.map(col => totalsRow[col.key]);
  }, [columns, totalsRow]);

  // ── Footer stats ──
  const selectedCount = useMemo(() => Object.keys(selectedRows).length, [selectedRows]);
  const editableCount = useMemo(() => columns.filter(col => col.editable).length, [columns]);

  // ── Loading skeleton ──
  if (loading) {
    return (
      <div
        className={`overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-hair)] bg-[var(--bg-surface)] ${className}`}
      >
        <div className="animate-pulse">
          <div className="h-12 bg-[var(--bg-sunken)]" />
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className="h-12 border-t border-[var(--border-hair)] bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      </div>
    );
  }

  // ── Empty state ──
  if (data.length === 0) {
    return (
      <div
        className={`rounded-[var(--radius-lg)] border border-[var(--border-hair)] bg-[var(--bg-surface)] p-12 text-center ${className}`}
      >
        <p className="text-[var(--text-2)]">{emptyMessage}</p>
      </div>
    );
  }

  // ── Main table ──
  return (
    <div
      className={`flex flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-hair)] bg-[var(--bg-surface)] ${className}`}
    >
      {/* Header */}
      <div
        className={`flex border-b border-[var(--border-hair)] bg-[var(--bg-surface)] text-sm font-medium ${stickyHeader ? 'sticky top-0 z-20' : ''}`}
        style={{ minHeight: `${resolvedRowHeight}px` }}
      >
        {columns.map((col, colIdx) => (
          <Cell
            key={col.key}
            width={col.width}
            flex={!col.width}
            align={col.align}
            isFrozen={frozenCols > 0 && colIdx < frozenCols}
            frozenLeft={frozenLeftOffsets[colIdx]}
            isStickyHeader
            className={densityPaddingY}
          >
            <span className="text-[var(--text-2)]">{col.header}</span>
          </Cell>
        ))}
      </div>

      {/* Body — virtualized */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="relative flex-1 overflow-auto"
        style={{ maxHeight: '600px', contentVisibility: 'auto' as React.CSSProperties['contentVisibility'] }}
      >
        <div style={{ height: `${range.totalHeight}px`, position: 'relative' }}>
          {visibleItems.map(({ item, index, offset }) => {
            const rowId = getRowIdentity(item, index);
            const isSelected = selectedId !== undefined && rowId === String(selectedId);
            const isSelectionActive = Boolean(selection && selectedRows[rowId]);
            const isExpanded = expandedRowId === rowId;
            const extraRowClass = rowClassName?.(item, index) ?? '';

            return (
              <div
                key={rowId}
                className={`absolute left-0 right-0 flex border-b border-[var(--border-hair)] transition-colors ${
                  onRowClick ? 'cursor-pointer hover:bg-[var(--bg-sunken)]' : ''
                } ${
                  isSelected || isSelectionActive
                    ? 'bg-[var(--iris-soft)]'
                    : 'bg-[var(--bg-surface)]'
                } ${isExpanded ? '-translate-y-0.5 shadow-sm' : ''} ${extraRowClass}`}
                style={{ height: `${resolvedRowHeight}px`, top: `${offset}px` }}
                onClick={() => {
                  handleRowSelection(rowId);
                  handleRowExpand(rowId);
                  onRowClick?.(item, index);
                }}
              >
                {columns.map((col, colIdx) => {
                  const cellId = getCellId(String(rowId), col.key);
                  const isEditing =
                    activeCell?.rowId === String(rowId) && activeCell?.columnKey === col.key;

                  return (
                    <Cell
                      key={col.key}
                      width={col.width}
                      flex={!col.width}
                      align={col.align}
                      isFrozen={frozenCols > 0 && colIdx < frozenCols}
                      frozenLeft={frozenLeftOffsets[colIdx]}
                      isEdited={isEdited(cellId)}
                      className={densityPaddingY}
                      style={{
                        backgroundColor:
                          frozenCols > 0 && colIdx < frozenCols
                            ? isSelected || isSelectionActive
                              ? 'var(--iris-soft)'
                              : 'var(--bg-surface)'
                            : undefined,
                      }}
                      onClick={e => {
                        if (!col.editable || !onEdit) return;
                        e.stopPropagation();
                      }}
                      onDoubleClick={e => {
                        if (!col.editable || !onEdit) return;
                        e.stopPropagation();
                        startEdit(String(rowId), col, item);
                      }}
                    >
                      {isEditing ? (
                        <input
                          autoFocus
                          type={col.editor === 'number' ? 'number' : 'text'}
                          value={editDraft}
                          onClick={e => e.stopPropagation()}
                          onChange={e => setEditDraft(e.target.value)}
                          onBlur={cancelEdit}
                          onKeyDown={async e => {
                            e.stopPropagation();
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              await commitEdit(String(rowId), col, item);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              cancelEdit();
                            } else if (e.key === 'Tab') {
                              e.preventDefault();
                              await commitEdit(String(rowId), col, item, e.shiftKey ? 'prev' : 'next');
                            }
                          }}
                          className="w-full rounded-md border border-[var(--iris)] bg-[var(--bg-surface)] px-2 py-1 text-sm outline-none ring-2 ring-[var(--iris-soft)]"
                        />
                      ) : col.render ? (
                        col.render(item, index)
                      ) : (
                        (item as Record<string, unknown>)[col.key] as React.ReactNode
                      )}
                    </Cell>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Expanded row detail */}
      {expandedRow && onRowExpand && (
        <div className="border-t border-[var(--border-hair)] bg-[var(--bg-sunken)] px-4 py-3">
          {onRowExpand(expandedRow)}
        </div>
      )}

      {/* Totals row */}
      {totalsRow && (
        <div className="border-t border-[var(--border-hair)] bg-[var(--bg-sunken)]">
          <div className="flex text-sm font-medium" style={{ minHeight: `${resolvedRowHeight}px` }}>
            {columns.map((col, colIdx) => (
              <Cell
                key={col.key}
                width={col.width}
                flex={!col.width}
                align={col.align}
                isFrozen={frozenCols > 0 && colIdx < frozenCols}
                frozenLeft={frozenLeftOffsets[colIdx]}
                style={{ backgroundColor: frozenCols > 0 && colIdx < frozenCols ? 'var(--bg-sunken)' : undefined }}
              >
                {colIdx === 0 ? (
                  <span className="text-[var(--text-2)]">Totals</span>
                ) : col.includeInTotals === false ? (
                  <span />
                ) : (
                  <span className="font-mono text-[var(--text-1)]">
                    {String(totalsColumnValues?.[colIdx] ?? '')}
                  </span>
                )}
              </Cell>
            ))}
          </div>
        </div>
      )}

      {/* Footer bar */}
      <div className="flex items-center justify-between border-t border-[var(--border-hair)] bg-[var(--bg-surface)] px-4 py-2 text-xs text-[var(--text-2)]">
        <span>
          Showing {range.startIndex + 1}–{Math.min(range.endIndex + 1, data.length)} of{' '}
          {data.length} rows
        </span>
        <div className="flex items-center gap-4">
          {selection && <span className="text-[var(--iris)]">Selected: {selectedCount}</span>}
          {editableCount > 0 && (
            <span className="text-[var(--amber)]">
              Edit: Enter commit, Esc revert, Tab next
            </span>
          )}
          <span className="text-[var(--mint)]">
            {density === 'compact'
              ? 'Compact density'
              : density === 'comfortable'
                ? 'Comfortable density'
                : 'Regular density'}
          </span>
        </div>
      </div>
    </div>
  );
}

export default DataTable;
