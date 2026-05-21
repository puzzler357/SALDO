import React, { useState, useEffect } from 'react';
import { Account, AccountType } from '../../../types';
import { getAccountTypeLabel, formatCurrency } from '../../../utils/formatters';
import { useAccounting } from '../../../context/AccountingContext';
import { useLanguage } from '../../../context/LanguageContext';

interface TransactionFormProps {
  accounts: Account[];
  onSave: (data: {
    date: string;
    description: string;
    amount: number;
    debitAccountId: string;
    creditAccountId: string;
    reference: string;
    projectId?: string;
    currency?: string;
    exchangeRate?: number;
  }) => void;
  onCancel: () => void;
}

export const TransactionForm: React.FC<TransactionFormProps> = ({ accounts, onSave, onCancel }) => {
  const { t } = useLanguage();
  const { projects } = useAccounting();
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    description: '',
    amount: '',
    debitAccountId: '',
    creditAccountId: '',
    reference: '',
    projectId: '',
    currency: 'TMT',
    exchangeRate: '1'
  });

  const [error, setError] = useState<string | null>(null);

  const currencies = ['TMT', 'USD', 'EUR', 'RUB', 'CNY'];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validation
    if (!formData.description || !formData.amount || !formData.debitAccountId || !formData.creditAccountId) {
      setError(t('common.required_fields'));
      return;
    }

    if (Number(formData.amount) <= 0) {
      setError(t('accounting.error.amount_zero'));
      return;
    }

    if (formData.debitAccountId === formData.creditAccountId) {
      setError(t('accounting.error.same_account'));
      return;
    }

    const rate = Number(formData.exchangeRate) || 1;
    const enteredAmount = Number(formData.amount);
    
    // System always stores Base Currency (TMT) in the 'amount' field for consistency in reports
    const baseAmount = formData.currency === 'TMT' ? enteredAmount : enteredAmount * rate;

    onSave({
      date: formData.date,
      description: formData.description,
      amount: baseAmount, // Saving converted amount as main amount
      debitAccountId: formData.debitAccountId,
      creditAccountId: formData.creditAccountId,
      reference: formData.reference,
      projectId: formData.projectId,
      currency: formData.currency,
      exchangeRate: rate
    });
  };

  // Group accounts by type for better select UX
  const groupedAccounts = accounts.reduce((acc, account) => {
    if (!acc[account.type]) acc[account.type] = [];
    acc[account.type].push(account);
    return acc;
  }, {} as Record<AccountType, Account[]>);

  const renderAccountOptions = () => {
    return Object.keys(groupedAccounts).map((type) => (
      <optgroup key={type} label={t(getAccountTypeLabel(type as AccountType))}>
        {groupedAccounts[type as AccountType].map(acc => (
          <option key={acc.id} value={acc.id}>
            {acc.code} - {acc.name}
          </option>
        ))}
      </optgroup>
    ));
  };

  const calculatedBase = Number(formData.amount) * (Number(formData.exchangeRate) || 1);

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-300 text-sm p-3 rounded-lg border border-red-200 dark:border-red-800">
          {error}
        </div>
      )}

      {/* Date & Ref */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            {t('common.date')} *
          </label>
          <input
            type="date"
            required
            value={formData.date}
            onChange={(e) => setFormData({ ...formData, date: e.target.value })}
            className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            Doc Ref
          </label>
          <input
            type="text"
            placeholder="INV-123"
            value={formData.reference}
            onChange={(e) => setFormData({ ...formData, reference: e.target.value })}
            className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
      </div>

      {/* Description */}
      <div>
        <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
          {t('common.description')} *
        </label>
        <input
          type="text"
          required
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
        />
      </div>

      {/* Accounts: Debit & Credit */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            {t('accounting.form.debit')} *
          </label>
          <select
            required
            value={formData.debitAccountId}
            onChange={(e) => setFormData({ ...formData, debitAccountId: e.target.value })}
            className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none appearance-none"
          >
            <option value="">-- {t('common.add')} --</option>
            {renderAccountOptions()}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            {t('accounting.form.credit')} *
          </label>
          <select
            required
            value={formData.creditAccountId}
            onChange={(e) => setFormData({ ...formData, creditAccountId: e.target.value })}
            className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none appearance-none"
          >
            <option value="">-- {t('common.add')} --</option>
            {renderAccountOptions()}
          </select>
        </div>
      </div>

      {/* Currency & Amount */}
      <div className="bg-gray-50 dark:bg-gray-800/50 p-4 rounded-lg border border-gray-300 dark:border-gray-600 space-y-4">
        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-1">
            <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
              {t('accounting.form.currency')}
            </label>
            <select
              value={formData.currency}
              onChange={(e) => setFormData({ ...formData, currency: e.target.value, exchangeRate: e.target.value === 'TMT' ? '1' : formData.exchangeRate })}
              className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
            >
              {currencies.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          
          <div className="col-span-2">
            <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
              {t('common.amount')} ({formData.currency}) *
            </label>
            <input
              type="number"
              required
              min="0.01"
              step="0.01"
              placeholder="0.00"
              value={formData.amount}
              onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
              className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none font-mono text-lg"
            />
          </div>
        </div>

        {formData.currency !== 'TMT' && (
          <div className="grid grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
                {t('accounting.form.rate')}
              </label>
              <input
                type="number"
                required
                min="0.0001"
                step="0.0001"
                value={formData.exchangeRate}
                onChange={(e) => setFormData({ ...formData, exchangeRate: e.target.value })}
                className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none font-mono"
              />
            </div>
            <div className="text-right pb-2">
              <span className="text-xs text-gray-500 dark:text-gray-400 block">{t('accounting.form.base_equiv')}:</span>
              <span className="text-lg font-bold text-gray-900 dark:text-gray-100">{formatCurrency(calculatedBase)}</span>
            </div>
          </div>
        )}
      </div>

      {/* Project Selector */}
      <div>
        <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
          {t('nav.projects')}
        </label>
        <select
          value={formData.projectId}
          onChange={(e) => setFormData({ ...formData, projectId: e.target.value })}
          className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
        >
          <option value="">-- {t('common.add')} --</option>
          {projects.filter(p => p.status === 'ACTIVE').map(p => (
            <option key={p.id} value={p.id}>
              {p.code} - {p.name}
            </option>
          ))}
        </select>
      </div>

      {/* Actions */}
      <div className="flex justify-end space-x-3 pt-4 border-t border-gray-300 dark:border-gray-600 mt-6">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-light-text dark:hover:text-dark-text hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600-500 text-white hover:bg-blue-600-600 transition-colors shadow-sm"
        >
          {t('common.save')}
        </button>
      </div>
    </form>
  );
};


