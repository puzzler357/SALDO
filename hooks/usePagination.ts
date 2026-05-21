import { useState, useMemo, useEffect } from 'react';

export interface PaginationResult<T> {
  currentData: T[];
  currentPage: number;
  maxPage: number;
  pageSize: number;
  totalItems: number;
  next: () => void;
  prev: () => void;
  jump: (page: number) => void;
  setPageSize: (size: number) => void;
  startIndex: number;
  endIndex: number;
}

export const usePagination = <T,>(data: T[], itemsPerPage: number = 25): PaginationResult<T> => {
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(itemsPerPage);

  // Reset to page 1 if data reference changes or filtered count changes significantly
  // We check data.length to reset when filtering occurs
  useEffect(() => {
    setCurrentPage(1);
  }, [data.length]);

  const maxPage = Math.max(1, Math.ceil(data.length / pageSize));

  const currentData = useMemo(() => {
    const begin = (currentPage - 1) * pageSize;
    const end = begin + pageSize;
    return data.slice(begin, end);
  }, [data, currentPage, pageSize]);

  const next = () => {
    setCurrentPage((prev) => Math.min(prev + 1, maxPage));
  };

  const prev = () => {
    setCurrentPage((prev) => Math.max(prev - 1, 1));
  };

  const jump = (page: number) => {
    const pageNumber = Math.max(1, Math.min(page, maxPage));
    setCurrentPage(pageNumber);
  };

  // Ensure current page is valid if maxPage shrinks
  useEffect(() => {
    if (currentPage > maxPage) {
      setCurrentPage(maxPage);
    }
  }, [maxPage, currentPage]);

  const startIndex = (currentPage - 1) * pageSize + 1;
  const endIndex = Math.min(startIndex + pageSize - 1, data.length);

  return { 
    currentData, 
    currentPage, 
    maxPage, 
    pageSize, 
    totalItems: data.length,
    next, 
    prev, 
    jump, 
    setPageSize,
    startIndex,
    endIndex
  };
};