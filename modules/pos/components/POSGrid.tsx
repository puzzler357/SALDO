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
                ? 'bg-gray-100 dark:bg-dark-surface/50 border-light-border dark:border-dark-border opacity-50 cursor-not-allowed' 
                : 'bg-white dark:bg-dark-surface border-light-border dark:border-dark-border hover:border-primary dark:hover:border-neon-blue hover:shadow-md dark:hover:shadow-neon-blue/20 active:scale-95'}
            `}
          >
            {/* Stock Badge */}
            <div className={`absolute top-2 right-2 text-[10px] font-bold px-1.5 py-0.5 rounded ${
              isOutOfStock ? 'bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400' : 
              isLowStock ? 'bg-yellow-100 dark:bg-yellow-900/50 text-yellow-600 dark:text-yellow-400' : 'bg-green-100 dark:bg-green-900/50 text-green-600 dark:text-green-400'
            }`}>
              {stock} {item.unit}
            </div>

            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-gray-100 to-gray-200 dark:from-gray-700 dark:to-gray-800 mb-3 flex items-center justify-center text-xl text-gray-700 dark:text-gray-300">
              {item.name.charAt(0)}
            </div>
            
            <div className="font-bold text-light-text dark:text-white text-sm line-clamp-2 h-10 mb-1 leading-tight">
              {item.name}
            </div>
            <div className="text-xs text-light-textSec dark:text-dark-textSec font-mono mb-2">{item.sku}</div>
            
            <div className="mt-auto font-mono font-bold text-primary dark:text-neon-blue text-lg">
              {formatCurrency(item.salesPrice)}
            </div>
          </button>
        );
      })}
    </div>
  );
};