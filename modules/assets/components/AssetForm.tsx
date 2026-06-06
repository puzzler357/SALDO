import React, { useState } from 'react';
import { Asset, Account } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { formatCurrency } from '../../../utils/formatters';

interface AssetFormProps {
  accounts: Account[];
  onSave: (data: Omit<Asset, 'id' | 'accumulatedDepreciation' | 'isFullyDepreciated'>, createTransaction: boolean, paymentAccountId?: string) => void;
  onCancel: () => void;
}

export const AssetForm: React.FC<AssetFormProps> = ({ accounts, onSave, onCancel }) => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    name: '',
    serialNumber: '',
    purchaseDate: new Date().toISOString().split('T')[0],
    cost: '',
    usefulLifeMonths: '60', // Default 5 years
  });

  const [createTransaction, setCreateTransaction] = useState(true);
  const [paymentAccountId, setPaymentAccountId] = useState('');

  // Filter asset payment accounts (Cash/Bank)
  const paymentAccounts = accounts.filter(a => a.type === 'ASSET');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (createTransaction && !paymentAccountId) {
      alert(t('assets.form.select_account'));
      return;
    }

    onSave({
      name: formData.name,
      serialNumber: formData.serialNumber,
      purchaseDate: formData.purchaseDate,
      cost: Number(formData.cost),
      usefulLifeMonths: Number(formData.usefulLifeMonths),
    }, createTransaction, paymentAccountId);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('assets.table.name')}
        </label>
        <input
          type="text"
          required
          value={formData.name}
          onChange={e => setFormData({...formData, name: e.target.value})}
          placeholder="MacBook Pro M3, Toyota Corolla, etc."
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('assets.form.serial')}
          </label>
          <input
            type="text"
            value={formData.serialNumber}
            onChange={e => setFormData({...formData, serialNumber: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('assets.form.purchase_date')}
          </label>
          <input
            type="date"
            required
            value={formData.purchaseDate}
            onChange={e => setFormData({...formData, purchaseDate: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('assets.table.cost')} (TMT)
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            required
            value={formData.cost}
            onChange={e => setFormData({...formData, cost: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary font-mono"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('assets.table.life')}
          </label>
          <input
            type="number"
            min="1"
            required
            value={formData.usefulLifeMonths}
            onChange={e => setFormData({...formData, usefulLifeMonths: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          />
          <span className="text-xs text-light-textSec dark:text-dark-textSec">
            {t('assets.form.life_hint')}
          </span>
        </div>
      </div>

      <div className="bg-light-bg dark:bg-dark-bg/50 p-4 rounded-lg border border-light-border dark:border-dark-border">
        <label className="flex items-center space-x-2 cursor-pointer mb-3">
          <input
            type="checkbox"
            checked={createTransaction}
            onChange={e => setCreateTransaction(e.target.checked)}
            className="rounded border-light-border dark:border-dark-border text-primary focus:ring-primary"
          />
          <span className="text-sm font-medium text-light-text dark:text-dark-text">
            {t('assets.form.purchase_tx')}
          </span>
        </label>
        
        {createTransaction && (
          <div>
            <select
              value={paymentAccountId}
              onChange={e => setPaymentAccountId(e.target.value)}
              className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">{t('assets.form.payment_source')}</option>
              {paymentAccounts.map(acc => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({formatCurrency(acc.balance)})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="flex justify-end space-x-3 pt-4 border-t border-light-border dark:border-dark-border mt-6">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm font-medium text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-light-bg dark:hover:bg-dark-bg transition-colors"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg text-sm font-medium bg-primary text-white hover:bg-[color:var(--iris)]/85 transition-colors shadow-sm"
        >
          {t('common.save')}
        </button>
      </div>
    </form>
  );
};