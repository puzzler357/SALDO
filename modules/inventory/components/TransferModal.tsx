import React, { useState } from 'react';
import { InventoryItem, Warehouse } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';

interface TransferModalProps {
  item: InventoryItem;
  warehouses: Warehouse[];
  onConfirm: (itemId: string, fromWhId: string, toWhId: string, qty: number) => void;
  onCancel: () => void;
}

export const TransferModal: React.FC<TransferModalProps> = ({ item, warehouses, onConfirm, onCancel }) => {
  const { t } = useLanguage();
  const [fromWhId, setFromWhId] = useState('');
  const [toWhId, setToWhId] = useState('');
  const [qty, setQty] = useState(1);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromWhId || !toWhId || fromWhId === toWhId || qty <= 0) return;
    onConfirm(item.id, fromWhId, toWhId, qty);
  };

  const currentStock = fromWhId ? (item.stockByLocation?.[fromWhId] || 0) : 0;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="bg-gray-50 dark:bg-gray-800/50 p-3 rounded-lg border border-light-border dark:border-dark-border">
        <h4 className="font-bold text-light-text dark:text-dark-text">{item.name}</h4>
        <div className="text-sm text-light-textSec dark:text-dark-textSec mt-1">
          {t('inventory.table.quantity')}: {item.quantity} {item.unit}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('inventory.transfer.source')}
          </label>
          <select
            required
            value={fromWhId}
            onChange={e => setFromWhId(e.target.value)}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary text-sm"
          >
            <option value="">{t('cmd.footer.select')}...</option>
            {warehouses.map(w => (
              <option key={w.id} value={w.id}>
                {w.name} ({item.stockByLocation?.[w.id] || 0})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('inventory.transfer.dest')}
          </label>
          <select
            required
            value={toWhId}
            onChange={e => setToWhId(e.target.value)}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary text-sm"
          >
            <option value="">{t('cmd.footer.select')}...</option>
            {warehouses.filter(w => w.id !== fromWhId).map(w => (
              <option key={w.id} value={w.id}>
                {w.name} ({item.stockByLocation?.[w.id] || 0})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('inventory.modal.qty')}
        </label>
        <input
          type="number"
          min="1"
          max={currentStock}
          value={qty}
          onChange={e => setQty(Number(e.target.value))}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        />
        {fromWhId && (
          <div className="text-xs text-right mt-1 text-light-textSec dark:text-dark-textSec">
            Max: {currentStock}
          </div>
        )}
      </div>

      <div className="flex justify-end space-x-3 pt-4 border-t border-light-border dark:border-dark-border mt-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm font-medium text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg text-sm font-medium bg-primary-500 text-white hover:bg-primary-600 transition-colors shadow-sm"
        >
          {t('inventory.transfer')}
        </button>
      </div>
    </form>
  );
};