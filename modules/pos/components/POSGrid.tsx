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
        const stock = Math.round((item.stockByLocation?.[warehouseId] || 0) * 1000) / 1000;
        const isLowStock = stock < 5;
        const isOutOfStock = stock <= 0;

        return (
          <button
            key={item.id}
            onClick={() => onAdd(item)}
            className={`
              relative flex flex-col items-start p-4 rounded-xl border transition-all duration-200 text-left group
              ${isOutOfStock
                ? 'bg-[var(--bg-sunken)] border-[var(--border-hair)] opacity-70 hover:border-[var(--amber)] hover:shadow-md active:scale-95'
                : 'bg-[var(--bg-surface)] border-[var(--border-hair)] hover:border-[var(--iris)] dark:hover:border-[var(--iris)] hover:shadow-md dark:hover:shadow-[0_10px_30px_rgba(91,107,255,0.22)] active:scale-95'}
            `}
          >
            {/* Stock Badge */}
            <div className={`absolute top-2 right-2 text-[10px] font-bold px-1.5 py-0.5 rounded ${
              isOutOfStock ? 'bg-[color:var(--coral)]/15 text-[var(--coral)]' : 
              isLowStock ? 'bg-[color:var(--amber)]/15 text-[var(--amber)]' : 'bg-[color:var(--mint)]/15 text-[var(--mint)]'
            }`}>
              {stock} {item.unit}
            </div>

            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-light-hover to-light-border dark:from-dark-hover dark:to-dark-border mb-3 flex items-center justify-center text-xl text-[var(--text-1)]">
              {item.name.charAt(0)}
            </div>
            
            <div className="font-bold text-[var(--text-1)] text-sm line-clamp-2 h-10 mb-1 leading-tight">
              {item.name}
            </div>
            <div className="text-xs text-[var(--text-2)] font-mono mb-2">{item.sku}</div>
            
            <div className="mt-auto text-lg font-mono font-bold text-[var(--iris)]">
              {formatCurrency(item.salesPrice)}
            </div>
          </button>
        );
      })}
    </div>
  );
};