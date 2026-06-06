import { useCallback, useMemo, useState } from 'react';

export const useSelectableIds = (initialIds: string[] = []) => {
  const [selectedIds, setSelectedIds] = useState<string[]>(initialIds);

  const clearSelection = useCallback(() => {
    setSelectedIds([]);
  }, []);

  const selectAll = useCallback((ids: string[], checked: boolean = true) => {
    if (!checked) {
      setSelectedIds([]);
      return;
    }

    setSelectedIds(Array.from(new Set(ids)));
  }, []);

  const toggleSelection = useCallback((id: string, checked: boolean) => {
    setSelectedIds((current) =>
      checked ? [...current, id] : current.filter((selectedId) => selectedId !== id)
    );
  }, []);

  const removeSelection = useCallback((id: string) => {
    setSelectedIds((current) => current.filter((selectedId) => selectedId !== id));
  }, []);

  const isSelected = useCallback(
    (id: string) => selectedIds.includes(id),
    [selectedIds]
  );

  const areAllSelected = useCallback(
    (ids: string[]) => ids.length > 0 && ids.every((id) => selectedIds.includes(id)),
    [selectedIds]
  );

  const selectedCount = selectedIds.length;
  const hasSelection = selectedCount > 0;

  return useMemo(
    () => ({
      selectedIds,
      selectedCount,
      hasSelection,
      setSelectedIds,
      clearSelection,
      selectAll,
      toggleSelection,
      removeSelection,
      isSelected,
      areAllSelected,
    }),
    [
      selectedIds,
      selectedCount,
      hasSelection,
      clearSelection,
      selectAll,
      toggleSelection,
      removeSelection,
      isSelected,
      areAllSelected,
    ]
  );
};
