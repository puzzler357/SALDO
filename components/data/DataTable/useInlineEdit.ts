import { useCallback, useMemo, useState } from 'react';

type EditDirection = 'next' | 'prev' | 'commit';

interface ActiveCell {
  rowId: string;
  columnKey: string;
}

interface UseInlineEditOptions<T> {
  data: T[];
  editableColumnIndices: number[];
  columns: Array<{ key: string }>;
  onEdit?: (rowId: string, columnId: string, value: unknown) => void | Promise<void>;
  getColumnValue: (column: { key: string }, item: T) => unknown;
  getRowId: (item: T, index: number) => string;
}

const EDITED_GLOW_MS = 1500;

/**
 * Provides inline-edit state management for DataTable.
 * Keyboard: Enter = commit, Esc = revert, Tab/Shift+Tab = commit + next/prev.
 * Edited cells get a 1.5s amber glow per spec.
 */
export function useInlineEdit<T>({
  editableColumnIndices,
  columns,
  onEdit,
  getColumnValue,
  getRowId,
  data,
}: UseInlineEditOptions<T>) {
  const [activeCell, setActiveCell] = useState<ActiveCell | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editedCells, setEditedCells] = useState<Record<string, number>>({});

  const getCellId = useCallback(
    (rowId: string, columnKey: string) => `${rowId}::${columnKey}`,
    []
  );

  const startEdit = useCallback(
    (rowId: string, column: { key: string; editor?: string }, item: T) => {
      if (!onEdit) return;
      const raw = getColumnValue(column, item);
      setActiveCell({ rowId, columnKey: column.key });
      setEditDraft(raw === null || raw === undefined ? '' : String(raw));
    },
    [getColumnValue, onEdit]
  );

  const markCellEdited = useCallback(
    (cellId: string) => {
      const startedAt = Date.now();
      setEditedCells(prev => ({ ...prev, [cellId]: startedAt }));

      window.setTimeout(() => {
        setEditedCells(prev => {
          if (prev[cellId] !== startedAt) return prev;
          const next = { ...prev };
          delete next[cellId];
          return next;
        });
      }, EDITED_GLOW_MS);
    },
    []
  );

  const moveEditFocus = useCallback(
    (rowId: string, currentKey: string, backwards: boolean) => {
      if (editableColumnIndices.length === 0) {
        setActiveCell(null);
        setEditDraft('');
        return;
      }

      const currentIdx = columns.findIndex(c => c.key === currentKey);
      const editablePos = editableColumnIndices.findIndex(i => i === currentIdx);

      if (editablePos < 0) {
        setActiveCell(null);
        setEditDraft('');
        return;
      }

      const nextPos = backwards ? editablePos - 1 : editablePos + 1;
      if (nextPos < 0 || nextPos >= editableColumnIndices.length) {
        setActiveCell(null);
        setEditDraft('');
        return;
      }

      const nextCol = columns[editableColumnIndices[nextPos]];
      setActiveCell({ rowId, columnKey: nextCol.key });
    },
    [columns, editableColumnIndices]
  );

  const commitEdit = useCallback(
    async (
      rowId: string,
      column: { key: string; editor?: string; parseValue?: (raw: string, item: T) => unknown },
      item: T,
      direction?: EditDirection
    ) => {
      if (!onEdit) return;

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
      markCellEdited(getCellId(String(rowId), column.key));

      if (direction === 'next') {
        moveEditFocus(String(rowId), column.key, false);
        return;
      }
      if (direction === 'prev') {
        moveEditFocus(String(rowId), column.key, true);
        return;
      }

      setActiveCell(null);
      setEditDraft('');
    },
    [editDraft, getCellId, markCellEdited, moveEditFocus, onEdit]
  );

  const cancelEdit = useCallback(() => {
    setActiveCell(null);
    setEditDraft('');
  }, []);

  return {
    activeCell,
    editDraft,
    editedCells,
    setEditDraft,
    startEdit,
    commitEdit,
    cancelEdit,
    moveEditFocus,
    getCellId,
    isEdited: useCallback(
      (cellId: string) => editedCells[cellId] !== undefined,
      [editedCells]
    ),
  };
}
