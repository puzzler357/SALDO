/**
 * Batch Operations Hook
 * 
 * Provides multi-select and batch operation capabilities for tables and lists.
 */

import { useState, useCallback } from 'react';

export interface BatchOperationsConfig<T> {
  onDelete?: (items: T[]) => Promise<void> | void;
  onEdit?: (items: T[]) => Promise<void> | void;
  onExport?: (items: T[]) => Promise<void> | void;
  customActions?: Array<{
    label: string;
    icon?: string;
    action: (items: T[]) => Promise<void> | void;
    variant?: 'primary' | 'secondary' | 'danger';
  }>;
}

export interface BatchOperationsState<T> {
  selectedItems: Set<string>;
  isAllSelected: boolean;
  selectedCount: number;
  selectItem: (id: string) => void;
  deselectItem: (id: string) => void;
  toggleItem: (id: string) => void;
  selectAll: (ids: string[]) => void;
  deselectAll: () => void;
  toggleAll: (ids: string[]) => void;
  isSelected: (id: string) => boolean;
  getSelectedItems: (items: T[], getItemId: (item: T) => string) => T[];
  executeBatchDelete: (items: T[]) => Promise<void>;
  executeBatchEdit: (items: T[]) => Promise<void>;
  executeBatchExport: (items: T[]) => Promise<void>;
}

/**
 * Hook for managing batch operations
 */
export function useBatchOperations<T extends { id?: string }>(
  config?: BatchOperationsConfig<T>
): BatchOperationsState<T> {
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());

  const selectItem = useCallback((id: string) => {
    setSelectedItems((prev) => new Set(prev).add(id));
  }, []);

  const deselectItem = useCallback((id: string) => {
    setSelectedItems((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const toggleItem = useCallback((id: string) => {
    setSelectedItems((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const selectAll = useCallback((ids: string[]) => {
    setSelectedItems(new Set(ids));
  }, []);

  const deselectAll = useCallback(() => {
    setSelectedItems(new Set());
  }, []);

  const toggleAll = useCallback((ids: string[]) => {
    setSelectedItems((prev) => {
      if (prev.size === ids.length) {
        return new Set();
      } else {
        return new Set(ids);
      }
    });
  }, []);

  const isSelected = useCallback(
    (id: string) => {
      return selectedItems.has(id);
    },
    [selectedItems]
  );

  const getSelectedItems = useCallback(
    (items: T[], getItemId: (item: T) => string): T[] => {
      return items.filter((item) => selectedItems.has(getItemId(item)));
    },
    [selectedItems]
  );

  const executeBatchDelete = useCallback(
    async (items: T[]) => {
      if (config?.onDelete) {
        await config.onDelete(items);
        deselectAll();
      }
    },
    [config, deselectAll]
  );

  const executeBatchEdit = useCallback(
    async (items: T[]) => {
      if (config?.onEdit) {
        await config.onEdit(items);
        deselectAll();
      }
    },
    [config, deselectAll]
  );

  const executeBatchExport = useCallback(
    async (items: T[]) => {
      if (config?.onExport) {
        await config.onExport(items);
        // Don't deselect after export
      }
    },
    [config]
  );

  return {
    selectedItems,
    isAllSelected: selectedItems.size > 0,
    selectedCount: selectedItems.size,
    selectItem,
    deselectItem,
    toggleItem,
    selectAll,
    deselectAll,
    toggleAll,
    isSelected,
    getSelectedItems,
    executeBatchDelete,
    executeBatchEdit,
    executeBatchExport,
  };
}
