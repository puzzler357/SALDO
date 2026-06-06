import { useMemo } from 'react';

interface ColumnDef<T> {
  key: string;
  width?: string;
}

/**
 * Compute frozen-column left offsets from explicit column widths.
 * Falls back to 160px for columns without explicit width.
 */
export function useColumnOffsets<T>(columns: ColumnDef<T>[]) {
  return useMemo(() => {
    const offsets: number[] = [];
    let left = 0;

    for (let i = 0; i < columns.length; i++) {
      offsets[i] = left;

      const width = columns[i]?.width;
      const parsedWidth =
        typeof width === 'string' && width.endsWith('px')
          ? Number.parseInt(width, 10)
          : NaN;

      left += Number.isFinite(parsedWidth) ? parsedWidth : 160;
    }

    return offsets;
  }, [columns]);
}
