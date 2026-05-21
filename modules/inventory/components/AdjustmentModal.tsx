import React, { useState, useEffect } from 'react';
import { InventoryItem, Warehouse, Account } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { formatCurrency } from '../../../utils/formatters';

interface AdjustmentModalProps {
  item: InventoryItem;
  warehouses: Warehouse[];
  accounts: Account[];
  onConfirm: (itemId: string, warehouseId: string, newQty: number, accountId: string, reason: string) => void;
  onCancel: () => void;
}

export const AdjustmentModal: React.FC<AdjustmentModalProps> = ({ item, warehouses, accounts, onConfirm, onCancel }) => {
  const { t } = useLanguage();
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id || '');
  const [currentQty, setCurrentQty] = useState(0);
  const [newQty, setNewQty] = useState<string>('');
  const [accountId, setAccountId] = useState('');
  const [reason, setReason] = useState('');

  // Update current quantity when warehouse changes
  useEffect(() => {
    setCurrentQty(item.stockByLocation?.[warehouseId] || 0);
    setNewQty((item.stockByLocation?.[warehouseId] || 0).toString());
  }, [warehouseId, item]);

  // Filter Expense/Revenue accounts suitable for adjustment
  const adjustmentAccounts = accounts.filter(a => 
    a.type === 'EXPENSE' || a.type === 'REVENUE' || a.type === 'EQUITY'
  );

  const diff = (Number(newQty) || 0) - currentQty;
  const valueDiff = diff * item.averageCost;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!warehouseId || !accountId || !newQty) return;
    if (diff === 0) {
      return;
    }
    onConfirm(item.id, warehouseId, Number(newQty), accountId, reason);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="bg-gray-50 dark:bg-gray-800/50 p-4 rounded-lg border border-light-border dark:border-dark-border">
        <h4 className="font-bold text-light-text dark:text-dark-text text-lg">{item.name}</h4>
        <div className="text-sm text-light-textSec dark:text-dark-textSec font-mono">{item.sku}</div>
        <div className="text-sm mt-2">{t('inventory.table.cost')}: {formatCurrency(item.averageCost)}</div>
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('inventory.location')}
        </label>
        <select
          required
          value={warehouseId}
          onChange={e => setWarehouseId(e.target.value)}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        >
          {warehouses.map(w => (
            <option key={w.id} value={w.id}>{w.name}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-4 items-end">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('inventory.table.quantity')}
          </label>
          <div className="w-full px-3 py-2 bg-gray-100 dark:bg-gray-700 rounded-lg text-gray-500 font-mono">
            {currentQty} {item.unit}
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('inventory.adjust.actual')}
          </label>
          <input
            type="number"
            required
            value={newQty}
            onChange={e => setNewQty(e.target.value)}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary font-bold font-mono"
          />
        </div>
      </div>

      <div className={`p-3 rounded-lg flex justify-between items-center ${diff < 0 ? 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300' : diff > 0 ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300' : 'bg-gray-100 dark:bg-gray-800 text-gray-500'}`}>
        <span className="font-bold text-sm">{t('inventory.adjust.diff')}: {diff > 0 ? '+' : ''}{diff} {item.unit}</span>
        <span className="font-mono text-sm">{formatCurrency(Math.abs(valueDiff))}</span>
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('inventory.adjust.account')}
        </label>
        <select
          required
          value={accountId}
          onChange={e => setAccountId(e.target.value)}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="">{t('cmd.footer.select')}...</option>
          {adjustmentAccounts.map(a => (
            <option key={a.id} value={a.id}>{a.name} ({a.type})</option>
          ))}
        </select>
        <p className="text-xs text-light-textSec dark:text-dark-textSec mt-1">
          {diff < 0 ? t('accounting.type.expense') : t('accounting.type.revenue')}
        </p>
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('inventory.adjust.reason')}
        </label>
        <input
          type="text"
          required
          placeholder="..."
          value={reason}
          onChange={e => setReason(e.target.value)}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        />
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
          disabled={diff === 0}
          className="px-4 py-2 rounded-lg text-sm font-medium bg-primary-500 text-white hover:bg-primary-600 transition-colors shadow-sm disabled:opacity-50"
        >
          {t('common.confirm')}
        </button>
      </div>
    </form>
  );
};