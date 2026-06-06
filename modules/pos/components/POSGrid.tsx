import React from 'react';
import { InventoryItem } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';

interface POSGridProps {
  items: InventoryItem[];
  onAdd: (item: InventoryItem) => void;
  warehouseId: string;
}

export const POSGrid: React.FC<POSGridProps> = ({ items, onAdd, warehouseId }) => {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
      {items.map(item => {
        const stock = item.stockByLocation?.[warehouseId] || 0;
        const isLowStock = stock < 5;
        const isOutOfStock = stock <= 0;

        return (
          <button
            key={item.id}
            onClick={() => !isOutOfStock && onAdd(item)}
            disabled={isOutOfStock}
            className={`
              relative flex flex-col items-start p-4 rounded-xl border transition-all duration-200 text-left group
              ${isOutOfStock 
                ? 'bg-light-hover dark:bg-dark-hover border-light-border dark:border-dark-border opacity-50 cursor-not-allowed' 
                : 'bg-white dark:bg-dark-surface border-light-border dark:border-dark-border hover:border-primary dark:hover:border-[var(--iris)] hover:shadow-md dark:hover:shadow-[0_10px_30px_rgba(91,107,255,0.22)] active:scale-95'}
            `}
          >
            {/* Stock Badge */}
            <div className={`absolute top-2 right-2 text-[10px] font-bold px-1.5 py-0.5 rounded ${
              isOutOfStock ? 'bg-[color:var(--coral)]/15 dark:bg-[color:var(--coral)]/50 text-[var(--coral)] dark:text-[var(--coral)]' : 
              isLowStock ? 'bg-[color:var(--amber)]/15 dark:bg-[color:var(--amber)]/50 text-[var(--amber)] dark:text-[var(--amber)]' : 'bg-[color:var(--mint)]/15 dark:bg-[color:var(--mint)]/50 text-[var(--mint)] dark:text-[var(--mint)]'
            }`}>
              {stock} {item.unit}
            </div>

            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-light-hover to-light-border dark:from-dark-hover dark:to-dark-border mb-3 flex items-center justify-center text-xl text-light-text dark:text-dark-text">
              {item.name.charAt(0)}
            </div>
            
            <div className="font-bold text-light-text dark:text-white text-sm line-clamp-2 h-10 mb-1 leading-tight">
              {item.name}
            </div>
            <div className="text-xs text-light-textSec dark:text-dark-textSec font-mono mb-2">{item.sku}</div>
            
            <div className="mt-auto text-lg font-mono font-bold text-primary dark:text-[var(--iris)]">
              {formatCurrency(item.salesPrice)}
            </div>
          </button>
        );
      })}
    </div>
  );
};