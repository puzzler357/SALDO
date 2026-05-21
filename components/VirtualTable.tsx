// ============================================
// Virtual Table Component
// High-performance table for 10,000+ rows
// Phase 3: Performance Optimization
// ============================================

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';

export interface VirtualTableColumn<T> {
  key: string;
  header: string;
  width?: string;
  render?: (item: T, index: number) => React.ReactNode;
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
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
}

/**
 * Virtual Table Component
 * Renders only visible rows for optimal performance
 * Handles 10,000+ rows smoothly at 60fps
 */
export function VirtualTable<T extends Record<string, any>>({
  data,
  columns,
  rowHeight = 48,
  overscan = 5,
  className = '',
  onRowClick,
  selectedId,
  getRowId,
  emptyMessage = 'No data available',
  loading = false
}: VirtualTableProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(600);

  // Calculate visible range
  const visibleRange = useMemo(() => {
    const startIndex = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const endIndex = Math.min(
      data.length - 1,
      Math.ceil((scrollTop + containerHeight) / rowHeight) + overscan
    );
    return { startIndex, endIndex };
  }, [scrollTop, containerHeight, rowHeight, overscan, data.length]);

  // Handle scroll
  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  // Measure container height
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

  // Total height for virtual scrolling
  const totalHeight = data.length * rowHeight;

  // Visible items
  const visibleItems = useMemo(() => {
    const items: Array<{ item: T; index: number; offset: number }> = [];
    for (let i = visibleRange.startIndex; i <= visibleRange.endIndex; i++) {
      if (data[i]) {
        items.push({
          item: data[i],
          index: i,
          offset: i * rowHeight
        });
      }
    }
    return items;
  }, [data, visibleRange, rowHeight]);

  // Loading skeleton
  if (loading) {
    return (
      <div className={`overflow-hidden rounded-lg border ${className}`}>
        <div className="animate-pulse">
          {/* Header skeleton */}
          <div className="h-12 bg-gray-200 dark:bg-gray-700" />
          {/* Row skeletons */}
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-12 bg-gray-100 dark:bg-gray-800 border-t" />
          ))}
        </div>
      </div>
    );
  }

  // Empty state
  if (data.length === 0) {
    return (
      <div className={`rounded-lg border p-12 text-center ${className}`}>
        <p className="text-gray-500 dark:text-gray-400">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className={`flex flex-col overflow-hidden rounded-lg border ${className}`}>
      {/* Header */}
      <div 
        className="flex bg-gray-50 dark:bg-gray-800 border-b font-medium text-sm sticky top-0 z-10"
        style={{ minHeight: `${rowHeight}px` }}
      >
        {columns.map((column) => (
          <div
            key={column.key}
            className={`flex items-center px-4 py-3 ${
              column.align === 'right' ? 'justify-end' : 
              column.align === 'center' ? 'justify-center' : 
              'justify-start'
            }`}
            style={{ width: column.width || 'auto', flex: column.width ? undefined : 1 }}
          >
            {column.header}
          </div>
        ))}
      </div>

      {/* Virtual Scroll Container */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-auto relative"
        style={{ maxHeight: '600px' }}
      >
        {/* Spacer for total height */}
        <div style={{ height: `${totalHeight}px`, position: 'relative' }}>
          {/* Visible rows */}
          {visibleItems.map(({ item, index, offset }) => {
            const rowId = getRowId ? getRowId(item) : index;
            const isSelected = selectedId !== undefined && rowId === selectedId;

            return (
              <div
                key={rowId}
                className={`flex absolute left-0 right-0 border-b transition-colors ${
                  onRowClick ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800' : ''
                } ${
                  isSelected ? 'bg-blue-50 dark:bg-blue-900/20' : 'bg-white dark:bg-gray-900'
                }`}
                style={{
                  height: `${rowHeight}px`,
                  top: `${offset}px`
                }}
                onClick={() => onRowClick?.(item, index)}
              >
                {columns.map((column) => (
                  <div
                    key={column.key}
                    className={`flex items-center px-4 py-2 text-sm ${
                      column.align === 'right' ? 'justify-end' : 
                      column.align === 'center' ? 'justify-center' : 
                      'justify-start'
                    }`}
                    style={{ width: column.width || 'auto', flex: column.width ? undefined : 1 }}
                  >
                    {column.render ? column.render(item, index) : item[column.key]}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer with row count */}
      <div className="flex items-center justify-between px-4 py-2 text-xs text-gray-500 bg-gray-50 dark:bg-gray-800 border-t">
        <span>
          Showing {visibleRange.startIndex + 1}-{Math.min(visibleRange.endIndex + 1, data.length)} of {data.length} rows
        </span>
        <span className="text-green-600 dark:text-green-400">
          Virtual scrolling enabled
        </span>
      </div>
    </div>
  );
}

export default VirtualTable;
