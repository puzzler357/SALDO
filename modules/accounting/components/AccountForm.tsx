import React, { useState } from 'react';
import { AccountType } from '../../../types';
import { getAccountTypeLabel } from '../../../utils/formatters';
import { useLanguage } from '../../../context/LanguageContext';

interface AccountFormProps {
  onSave: (data: {
    code: string;
    name: string;
    type: AccountType;
    description: string;
    currency: string;
  }) => void;
  onCancel: () => void;
}

export const AccountForm: React.FC<AccountFormProps> = ({ onSave, onCancel }) => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    type: 'ASSET' as AccountType,
    description: '',
    currency: 'TMT'
  });

  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.code || !formData.name) {
      setError(t('common.required_fields'));
      return;
    }
    onSave(formData);
  };

  const accountTypes: AccountType[] = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'];
  const currencies = ['TMT', 'USD', 'EUR', 'RUB', 'CNY'];

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-[color:var(--coral)]/12 text-[var(--coral)] text-sm p-3 rounded-lg border border-[color:var(--coral)]/35 dark:border-[color:var(--coral)]/35">
          {error}
        </div>
      )}

      {/* Code */}
      <div>
        <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
          {t('account.form.code')}
        </label>
        <input
          type="text"
          required
          placeholder={t('account.form.code_ph')}
          value={formData.code}
          onChange={(e) => setFormData({ ...formData, code: e.target.value })}
          className="w-full bg-[var(--bg-surface)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--iris)] focus:border-transparent outline-none transition-all font-mono"
        />
      </div>

      {/* Name */}
      <div>
        <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
          {t('account.form.name')}
        </label>
        <input
          type="text"
          required
          placeholder={t('account.form.name_ph')}
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          className="w-full bg-[var(--bg-surface)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--iris)] focus:border-transparent outline-none transition-all"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        {/* Type */}
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('account.form.type')}
          </label>
          <select
            value={formData.type}
            onChange={(e) => setFormData({ ...formData, type: e.target.value as AccountType })}
            className="w-full bg-[var(--bg-surface)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--iris)] focus:border-transparent outline-none transition-all"
          >
            {accountTypes.map(type => (
              <option key={type} value={type}>
                {t(getAccountTypeLabel(type))}
              </option>
            ))}
          </select>
        </div>

        {/* Currency */}
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('accounting.form.currency')}
          </label>
          <select
            value={formData.currency}
            onChange={(e) => setFormData({ ...formData, currency: e.target.value })}
            className="w-full bg-[var(--bg-surface)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--iris)] focus:border-transparent outline-none transition-all"
          >
            {currencies.map(curr => (
              <option key={curr} value={curr}>{curr}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Description */}
      <div>
        <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
          {t('account.form.desc')}
        </label>
        <textarea
          rows={3}
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          className="w-full bg-[var(--bg-surface)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--iris)] focus:border-transparent outline-none transition-all"
        />
      </div>

      {/* Actions */}
      <div className="flex justify-end space-x-3 pt-4 border-t border-[var(--border-hair)] mt-6">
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
          {t('account.create')}
        </button>
      </div>
    </form>
  );
};


