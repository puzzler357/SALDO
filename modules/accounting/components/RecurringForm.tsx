import React, { useState } from 'react';
import { Account, Frequency, RecurringTemplate } from '../../../types';
import { getAccountTypeLabel } from '../../../utils/formatters';
import { useLanguage } from '../../../context/LanguageContext';

interface RecurringFormProps {
  accounts: Account[];
  onSave: (data: Omit<RecurringTemplate, 'id'>) => void;
  onCancel: () => void;
}

export const RecurringForm: React.FC<RecurringFormProps> = ({ accounts, onSave, onCancel }) => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    description: '',
    amount: '',
    debitAccountId: '',
    creditAccountId: '',
    frequency: 'MONTHLY' as Frequency,
    nextRunDate: new Date().toISOString().split('T')[0],
    active: true
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...formData,
      amount: Number(formData.amount)
    });
  };

  const groupedAccounts = accounts.reduce((acc, account) => {
    if (!acc[account.type]) acc[account.type] = [];
    acc[account.type].push(account);
    return acc;
  }, {} as Record<string, Account[]>);

  const renderAccountOptions = () => {
    return Object.keys(groupedAccounts).map((type) => (
      <optgroup key={type} label={t(getAccountTypeLabel(type as any))}>
        {groupedAccounts[type].map(acc => (
          <option key={acc.id} value={acc.id}>
            {acc.code} - {acc.name}
          </option>
        ))}
      </optgroup>
    ));
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
          {t('recurring.form.desc')}
        </label>
        <input
          type="text"
          required
          placeholder={t('recurring.form.desc_ph')}
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            {t('common.amount')} (TMT)
          </label>
          <input
            type="number"
            required
            min="0.01"
            value={formData.amount}
            onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
            className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none font-mono"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            {t('recurring.form.frequency')}
          </label>
          <select
            value={formData.frequency}
            onChange={(e) => setFormData({ ...formData, frequency: e.target.value as Frequency })}
            className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="DAILY">{t('freq.daily')}</option>
            <option value="WEEKLY">{t('freq.weekly')}</option>
            <option value="MONTHLY">{t('freq.monthly')}</option>
            <option value="YEARLY">{t('freq.yearly')}</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            {t('recurring.form.debit')}
          </label>
          <select
            required
            value={formData.debitAccountId}
            onChange={(e) => setFormData({ ...formData, debitAccountId: e.target.value })}
            className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="">{t('cmd.footer.select')}...</option>
            {renderAccountOptions()}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            {t('recurring.form.credit')}
          </label>
          <select
            required
            value={formData.creditAccountId}
            onChange={(e) => setFormData({ ...formData, creditAccountId: e.target.value })}
            className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="">{t('cmd.footer.select')}...</option>
            {renderAccountOptions()}
          </select>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
          {t('recurring.form.next_date')}
        </label>
        <input
          type="date"
          required
          value={formData.nextRunDate}
          onChange={(e) => setFormData({ ...formData, nextRunDate: e.target.value })}
          className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
        />
      </div>

      <div className="flex justify-end space-x-3 pt-4 border-t border-gray-300 dark:border-gray-600 mt-4">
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
          {t('recurring.create')}
        </button>
      </div>
    </form>
  );
};


