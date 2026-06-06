import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface UseVirtualRowsOptions {
  totalItems: number;
  rowHeight: number;
  overscan?: number;
  /** External scrollTop override (useful for synced scroll) */
  scrollTop?: number;
}

interface VirtualRowRange {
  startIndex: number;
  endIndex: number;
  totalHeight: number;
  offsetY: number;
}

/**
 * Hook for virtualized row ranges.
 * Returns which rows to render and their offsets for position:absolute layout.
 */
export function useVirtualRows({
  totalItems,
  rowHeight,
  overscan = 5,
  scrollTop: externalScrollTop,
}: UseVirtualRowsOptions) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [internalScrollTop, setInternalScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(600);

  const scrollTop = externalScrollTop ?? internalScrollTop;

  const handleScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      setInternalScrollTop(e.currentTarget.scrollTop);
    },
    []
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        setContainerHeight(entry.contentRect.height);
      }
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const range: VirtualRowRange = useMemo(() => {
    const startIndex = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const endIndex = Math.min(
      totalItems - 1,
      Math.ceil((scrollTop + containerHeight) / rowHeight) + overscan
    );
    const totalHeight = totalItems * rowHeight;
    const offsetY = startIndex * rowHeight;

    return { startIndex, endIndex, totalHeight, offsetY };
  }, [scrollTop, containerHeight, rowHeight, overscan, totalItems]);

  return {
    containerRef,
    handleScroll,
    range,
    containerHeight,
  };
}
