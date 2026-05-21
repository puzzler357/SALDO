import React, { useState } from 'react';
import { InventoryItem, InventoryOperationType, Account } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { formatCurrency } from '../../../utils/formatters';

interface OperationModalProps {
  item: InventoryItem;
  operation: InventoryOperationType;
  accounts: Account[];
  onConfirm: (data: { qty: number; unitPrice: number; accountId: string }) => void;
  onCancel: () => void;
}

export const OperationModal: React.FC<OperationModalProps> = ({ item, operation, accounts, onConfirm, onCancel }) => {
  const { t } = useLanguage();
  const [qty, setQty] = useState<string>('1');
  // For purchase: unit price is Cost Price. For sale: unit price is Sales Price.
  const [unitPrice, setUnitPrice] = useState<string>(operation === 'SALE' ? item.salesPrice.toString() : '');
  const [accountId, setAccountId] = useState('');

  // Filter accounts based on operation
  // Purchase: Need asset (Cash/Bank) to Credit
  // Sale: Need asset (Cash/Bank) to Debit
  const paymentAccounts = accounts.filter(a => ['ASSET'].includes(a.type));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qty || !unitPrice || !accountId) return;
    onConfirm({
      qty: Number(qty),
      unitPrice: Number(unitPrice),
      accountId
    });
  };

  const total = Number(qty) * Number(unitPrice);
  const isPurchase = operation === 'PURCHASE';

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="bg-gray-50 dark:bg-gray-800/50 p-3 rounded-lg border border-light-border dark:border-dark-border mb-4">
        <div className="text-sm text-light-textSec dark:text-dark-textSec mb-1">{t('inventory.stock_card')}</div>
        <div className="font-bold text-light-text dark:text-dark-text">{item.sku} - {item.name}</div>
        <div className="text-sm mt-1 flex justify-between">
          <span>{t('inventory.table.quantity')}: {item.quantity} {item.unit}</span>
          <span>{t('inventory.table.cost')}: {formatCurrency(item.averageCost)}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('inventory.modal.qty')}
          </label>
          <input
            type="number"
            min="1"
            required
            value={qty}
            onChange={e => setQty(e.target.value)}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary font-mono"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('inventory.table.price')} ({t('common.unit')})
          </label>
          <input
            type="number"
            min="0.01"
            step="0.01"
            required
            value={unitPrice}
            onChange={e => setUnitPrice(e.target.value)}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary font-mono"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('inventory.modal.account')}
        </label>
        <select
          required
          value={accountId}
          onChange={e => setAccountId(e.target.value)}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="">{t('cmd.footer.select')}...</option>
          {paymentAccounts.map(acc => (
            <option key={acc.id} value={acc.id}>
              {acc.name} ({formatCurrency(acc.balance)})
            </option>
          ))}
        </select>
        <p className="text-xs text-light-textSec dark:text-dark-textSec mt-1">
          {isPurchase ? t('accounting.credit') : t('accounting.debit')}
        </p>
      </div>

      <div className="flex justify-between items-center pt-4 border-t border-light-border dark:border-dark-border mt-6">
        <div className="text-lg font-bold text-light-text dark:text-dark-text">
          {formatCurrency(total)}
        </div>
        <div className="flex space-x-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-sm font-medium text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className={`px-4 py-2 rounded-lg text-sm font-medium text-white shadow-sm transition-colors ${
              isPurchase ? 'bg-secondary hover:bg-green-600' : 'bg-primary-500 hover:bg-primary-600'
            }`}
          >
            {t('common.confirm')}
          </button>
        </div>
      </div>
    </form>
  );
};