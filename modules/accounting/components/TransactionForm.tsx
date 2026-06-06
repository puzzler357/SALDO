import React, { useState, useEffect } from 'react';
import { Account, AccountType } from '../../../types';
import { getAccountTypeLabel, formatCurrency } from '../../../utils/formatters';
import { useAccounting } from '../../../context/AccountingContext';
import { useLanguage } from '../../../context/LanguageContext';
import { Select } from '../../../components/primitives';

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

  const accountOptions = Object.keys(groupedAccounts).flatMap((type) => {
    const typeLabel = t(getAccountTypeLabel(type as AccountType));
    return groupedAccounts[type as AccountType].map((acc) => ({
      value: acc.id,
      label: `${typeLabel}: ${acc.code} - ${acc.name}`,
    }));
  });

  const calculatedBase = Number(formData.amount) * (Number(formData.exchangeRate) || 1);

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-[color:var(--coral)]/12 dark:bg-[color:var(--coral)]/20 text-[var(--coral)] dark:text-[var(--coral)] text-sm p-3 rounded-lg border border-[color:var(--coral)]/35 dark:border-[color:var(--coral)]/35">
          {error}
        </div>
      )}

      {/* Date & Ref */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('common.date')} *
          </label>
          <input
            type="date"
            required
            value={formData.date}
            onChange={(e) => setFormData({ ...formData, date: e.target.value })}
            className="w-full bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            Doc Ref
          </label>
          <input
            type="text"
            placeholder="INV-123"
            value={formData.reference}
            onChange={(e) => setFormData({ ...formData, reference: e.target.value })}
            className="w-full bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
      </div>

      {/* Description */}
      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('common.description')} *
        </label>
        <input
          type="text"
          required
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          className="w-full bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text focus:ring-2 focus:ring-blue-500 outline-none"
        />
      </div>

      {/* Accounts: Debit & Credit */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('accounting.form.debit')} *
          </label>
          <Select
            value={formData.debitAccountId || '__none'}
            onValueChange={(value) => setFormData({ ...formData, debitAccountId: value === '__none' ? '' : value })}
            options={[{ value: '__none', label: `-- ${t('common.add')} --` }, ...accountOptions]}
            triggerClassName="w-full bg-light-card dark:bg-dark-card border-light-border dark:border-dark-border text-light-text dark:text-dark-text"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('accounting.form.credit')} *
          </label>
          <Select
            value={formData.creditAccountId || '__none'}
            onValueChange={(value) => setFormData({ ...formData, creditAccountId: value === '__none' ? '' : value })}
            options={[{ value: '__none', label: `-- ${t('common.add')} --` }, ...accountOptions]}
            triggerClassName="w-full bg-light-card dark:bg-dark-card border-light-border dark:border-dark-border text-light-text dark:text-dark-text"
          />
        </div>
      </div>

      {/* Currency & Amount */}
      <div className="bg-light-bg dark:bg-dark-bg p-4 rounded-lg border border-light-border dark:border-dark-border space-y-4">
        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-1">
            <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
              {t('accounting.form.currency')}
            </label>
              <Select
                value={formData.currency}
                onValueChange={(value) =>
                  setFormData({
                    ...formData,
                    currency: value,
                    exchangeRate: value === 'TMT' ? '1' : formData.exchangeRate,
                  })
                }
                options={currencies.map((c) => ({ value: c, label: c }))}
                triggerClassName="w-full bg-light-card dark:bg-dark-card border-light-border dark:border-dark-border text-light-text dark:text-dark-text"
              />
          </div>
          
          <div className="col-span-2">
            <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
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
              className="w-full bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text focus:ring-2 focus:ring-blue-500 outline-none font-mono text-lg"
            />
          </div>
        </div>

        {formData.currency !== 'TMT' && (
          <div className="grid grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
                {t('accounting.form.rate')}
              </label>
              <input
                type="number"
                required
                min="0.0001"
                step="0.0001"
                value={formData.exchangeRate}
                onChange={(e) => setFormData({ ...formData, exchangeRate: e.target.value })}
                className="w-full bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text focus:ring-2 focus:ring-blue-500 outline-none font-mono"
              />
            </div>
            <div className="text-right pb-2">
              <span className="text-xs text-light-textSec dark:text-dark-textSec block">{t('accounting.form.base_equiv')}:</span>
              <span className="text-lg font-bold text-light-text dark:text-dark-text">{formatCurrency(calculatedBase)}</span>
            </div>
          </div>
        )}
      </div>

      {/* Project Selector */}
      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('nav.projects')}
        </label>
        <Select
          value={formData.projectId || '__none'}
          onValueChange={(value) => setFormData({ ...formData, projectId: value === '__none' ? '' : value })}
          options={[
            { value: '__none', label: `-- ${t('common.add')} --` },
            ...projects
              .filter((p) => p.status === 'ACTIVE')
              .map((p) => ({ value: p.id, label: `${p.code} - ${p.name}` })),
          ]}
          triggerClassName="w-full bg-light-card dark:bg-dark-card border-light-border dark:border-dark-border text-light-text dark:text-dark-text"
        />
      </div>

      {/* Actions */}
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


