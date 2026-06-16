import React from 'react';
import { Icon } from './Icons';

interface PaginationProps {
  currentPage: number;
  maxPage: number;
  pageSize: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  onNext: () => void;
  onPrev: () => void;
  onPageSizeChange: (size: number) => void;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  maxPage,
  pageSize,
  totalItems,
  startIndex,
  endIndex,
  onNext,
  onPrev,
  onPageSizeChange
}) => {
  if (totalItems === 0) return null;

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between px-4 py-3 border-t border-[var(--border-hair)]  bg-[var(--bg-surface)]  gap-4">
      
      {/* Mobile: Simple Info */}
      <div className="flex flex-1 justify-between sm:hidden w-full">
        <button
          onClick={onPrev}
          disabled={currentPage === 1}
          className="relative inline-flex items-center px-4 py-2 border border-[var(--border-hair)]  text-sm font-medium rounded-md text-[var(--text-1)]  bg-[var(--bg-canvas)]  hover:bg-[var(--bg-sunken)] disabled:opacity-50"
        >
          Назад
        </button>
        <button
          onClick={onNext}
          disabled={currentPage === maxPage}
          className="ml-3 relative inline-flex items-center px-4 py-2 border border-[var(--border-hair)]  text-sm font-medium rounded-md text-[var(--text-1)]  bg-[var(--bg-canvas)]  hover:bg-[var(--bg-sunken)] disabled:opacity-50"
        >
          Вперед
        </button>
      </div>

      {/* Desktop: Full Controls */}
      <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <p className="text-sm text-[var(--text-2)] ">
            Показано <span className="font-medium">{startIndex}</span> - <span className="font-medium">{endIndex}</span> из <span className="font-medium">{totalItems}</span>
          </p>
          
          <div className="flex items-center gap-2">
            <span className="text-sm text-[var(--text-2)] ">Строк:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="text-sm border border-[var(--border-hair)]  rounded bg-[var(--bg-canvas)]  text-[var(--text-1)]  focus:outline-none focus:ring-1 focus:ring-[var(--iris)] p-1"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>
        </div>

        <div>
          <nav className="relative z-0 inline-flex rounded-md shadow-sm -space-x-px" aria-label="Pagination">
            <button
              onClick={onPrev}
              disabled={currentPage === 1}
              className="relative inline-flex items-center px-2 py-2 rounded-l-md border border-[var(--border-hair)]  bg-[var(--bg-canvas)]  text-sm font-medium text-[var(--text-2)]  hover:bg-[var(--bg-sunken)] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="sr-only">Previous</span>
              <Icon name="arrowRight" className="h-5 w-5 transform rotate-180" />
            </button>
            
            <div className="flex items-center justify-center px-4 border-t border-b border-[var(--border-hair)]  bg-[var(--bg-canvas)]  text-sm font-medium text-[var(--text-1)]  min-w-[3rem]">
              {currentPage} / {maxPage}
            </div>

            <button
              onClick={onNext}
              disabled={currentPage === maxPage}
              className="relative inline-flex items-center px-2 py-2 rounded-r-md border border-[var(--border-hair)]  bg-[var(--bg-canvas)]  text-sm font-medium text-[var(--text-2)]  hover:bg-[var(--bg-sunken)] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="sr-only">Next</span>
              <Icon name="arrowRight" className="h-5 w-5" />
            </button>
          </nav>
        </div>
      </div>
    </div>
  );
};