import React, { useState } from 'react';
import { Account, Frequency, RecurringTemplate } from '../../../types';
import { getAccountTypeLabel } from '../../../utils/formatters';
import { useLanguage } from '../../../context/LanguageContext';
import { Select } from '../../../components/primitives';
import { todayISO } from '../../../utils/dates';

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
    nextRunDate: todayISO(),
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

  const accountOptions = Object.keys(groupedAccounts).flatMap((type) => {
    const typeLabel = t(getAccountTypeLabel(type as any));
    return groupedAccounts[type].map((acc) => ({
      value: acc.id,
      label: `${typeLabel}: ${acc.code} - ${acc.name}`,
    }));
  });

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
          {t('recurring.form.desc')}
        </label>
        <input
          type="text"
          required
          placeholder={t('recurring.form.desc_ph')}
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          className="w-full bg-[var(--bg-surface)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--iris)] outline-none"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('common.amount')} (TMT)
          </label>
          <input
            type="number"
            required
            min="0.01"
            step="any"
            value={formData.amount}
            onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
            className="w-full bg-[var(--bg-surface)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--iris)] outline-none font-mono"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('recurring.form.frequency')}
          </label>
          <Select
            value={formData.frequency}
            onValueChange={(value) => setFormData({ ...formData, frequency: value as Frequency })}
            options={[
              { value: 'DAILY', label: t('freq.daily') },
              { value: 'WEEKLY', label: t('freq.weekly') },
              { value: 'MONTHLY', label: t('freq.monthly') },
              { value: 'YEARLY', label: t('freq.yearly') },
            ]}
            triggerClassName="w-full bg-[var(--bg-surface)] border-[var(--border-hair)] text-[var(--text-1)]"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('recurring.form.debit')}
          </label>
          <Select
            value={formData.debitAccountId || '__none'}
            onValueChange={(value) => setFormData({ ...formData, debitAccountId: value === '__none' ? '' : value })}
            options={[{ value: '__none', label: `${t('cmd.footer.select')}...` }, ...accountOptions]}
            triggerClassName="w-full bg-[var(--bg-surface)] border-[var(--border-hair)] text-[var(--text-1)]"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('recurring.form.credit')}
          </label>
          <Select
            value={formData.creditAccountId || '__none'}
            onValueChange={(value) => setFormData({ ...formData, creditAccountId: value === '__none' ? '' : value })}
            options={[{ value: '__none', label: `${t('cmd.footer.select')}...` }, ...accountOptions]}
            triggerClassName="w-full bg-[var(--bg-surface)] border-[var(--border-hair)] text-[var(--text-1)]"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
          {t('recurring.form.next_date')}
        </label>
        <input
          type="date"
          required
          value={formData.nextRunDate}
          onChange={(e) => setFormData({ ...formData, nextRunDate: e.target.value })}
          className="w-full bg-[var(--bg-surface)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--iris)] outline-none"
        />
      </div>

      <div className="flex justify-end space-x-3 pt-4 border-t border-[var(--border-hair)] mt-4">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm font-medium text-[var(--text-2)] hover:text-[var(--text-1)] hover:bg-[var(--bg-sunken)] transition-colors"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg text-sm font-medium bg-[var(--iris)] text-white hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors shadow-sm"
        >
          {t('recurring.create')}
        </button>
      </div>
    </form>
  );
};


