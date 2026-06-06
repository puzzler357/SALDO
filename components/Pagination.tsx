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
    <div className="flex flex-col sm:flex-row items-center justify-between px-4 py-3 border-t border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card gap-4">
      
      {/* Mobile: Simple Info */}
      <div className="flex flex-1 justify-between sm:hidden w-full">
        <button
          onClick={onPrev}
          disabled={currentPage === 1}
          className="relative inline-flex items-center px-4 py-2 border border-light-border dark:border-dark-border text-sm font-medium rounded-md text-light-text dark:text-dark-text bg-light-bg dark:bg-dark-bg hover:bg-light-hover dark:hover:bg-dark-hover disabled:opacity-50"
        >
          Назад
        </button>
        <button
          onClick={onNext}
          disabled={currentPage === maxPage}
          className="ml-3 relative inline-flex items-center px-4 py-2 border border-light-border dark:border-dark-border text-sm font-medium rounded-md text-light-text dark:text-dark-text bg-light-bg dark:bg-dark-bg hover:bg-light-hover dark:hover:bg-dark-hover disabled:opacity-50"
        >
          Вперед
        </button>
      </div>

      {/* Desktop: Full Controls */}
      <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <p className="text-sm text-light-textSec dark:text-dark-textSec">
            Показано <span className="font-medium">{startIndex}</span> - <span className="font-medium">{endIndex}</span> из <span className="font-medium">{totalItems}</span>
          </p>
          
          <div className="flex items-center gap-2">
            <span className="text-sm text-light-textSec dark:text-dark-textSec">Строк:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="text-sm border border-light-border dark:border-dark-border rounded bg-light-bg dark:bg-dark-bg text-light-text dark:text-dark-text focus:outline-none focus:ring-1 focus:ring-primary p-1"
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
              className="relative inline-flex items-center px-2 py-2 rounded-l-md border border-light-border dark:border-dark-border bg-light-bg dark:bg-dark-bg text-sm font-medium text-light-textSec dark:text-dark-textSec hover:bg-light-hover dark:hover:bg-dark-hover disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="sr-only">Previous</span>
              <Icon name="arrowRight" className="h-5 w-5 transform rotate-180" />
            </button>
            
            <div className="flex items-center justify-center px-4 border-t border-b border-light-border dark:border-dark-border bg-light-bg dark:bg-dark-bg text-sm font-medium text-light-text dark:text-dark-text min-w-[3rem]">
              {currentPage} / {maxPage}
            </div>

            <button
              onClick={onNext}
              disabled={currentPage === maxPage}
              className="relative inline-flex items-center px-2 py-2 rounded-r-md border border-light-border dark:border-dark-border bg-light-bg dark:bg-dark-bg text-sm font-medium text-light-textSec dark:text-dark-textSec hover:bg-light-hover dark:hover:bg-dark-hover disabled:opacity-50 disabled:cursor-not-allowed"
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