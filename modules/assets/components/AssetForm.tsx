import React, { useState } from 'react';
import { Asset, Account } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { formatCurrency } from '../../../utils/formatters';
import { todayISO } from '../../../utils/dates';

interface AssetFormProps {
  accounts: Account[];
  onSave: (data: Omit<Asset, 'id' | 'accumulatedDepreciation' | 'isFullyDepreciated'>, createTransaction: boolean, paymentAccountId?: string) => void;
  onCancel: () => void;
  initialData?: Asset;
}

export const AssetForm: React.FC<AssetFormProps> = ({ accounts, onSave, onCancel, initialData }) => {
  const { t } = useLanguage();
  const isEdit = !!initialData;
  const [formData, setFormData] = useState({
    name: initialData?.name ?? '',
    serialNumber: initialData?.serialNumber ?? '',
    purchaseDate: initialData?.purchaseDate ?? todayISO(),
    cost: initialData?.cost?.toString() ?? '',
    usefulLifeMonths: initialData?.usefulLifeMonths?.toString() ?? '60',
  });

  const [createTransaction, setCreateTransaction] = useState(!isEdit);
  const [paymentAccountId, setPaymentAccountId] = useState('');

  // Filter asset payment accounts (Cash/Bank)
  const paymentAccounts = accounts.filter(a => a.type === 'ASSET');

  const handleArrowNav = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const active = document.activeElement as HTMLElement;
    if (active.tagName !== 'INPUT') return;
    const inputs = Array.from(
      e.currentTarget.querySelectorAll<HTMLInputElement>('input:not([disabled]):not([type="hidden"]):not([type="checkbox"])')
    );
    const idx = inputs.indexOf(active as HTMLInputElement);
    if (idx === -1) return;
    e.preventDefault();
    const next = e.key === 'ArrowDown' ? inputs[idx + 1] : inputs[idx - 1];
    next?.focus();
  };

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
    <form onSubmit={handleSubmit} onKeyDown={handleArrowNav} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
          {t('assets.table.name')}
        </label>
        <input
          type="text"
          required
          value={formData.name}
          onChange={e => setFormData({...formData, name: e.target.value})}
          placeholder="MacBook Pro M3, Toyota Corolla, etc."
          className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('assets.form.serial')}
          </label>
          <input
            type="text"
            value={formData.serialNumber}
            onChange={e => setFormData({...formData, serialNumber: e.target.value})}
            className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('assets.form.purchase_date')}
          </label>
          <input
            type="date"
            required
            value={formData.purchaseDate}
            onChange={e => setFormData({...formData, purchaseDate: e.target.value})}
            className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('assets.table.cost')} (TMT)
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            required
            value={formData.cost}
            onChange={e => setFormData({...formData, cost: e.target.value})}
            className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)] font-mono"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('assets.table.life')}
          </label>
          <input
            type="number"
            min="1"
            required
            value={formData.usefulLifeMonths}
            onChange={e => setFormData({...formData, usefulLifeMonths: e.target.value})}
            className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
          />
          <span className="text-xs text-[var(--text-2)]">
            {t('assets.form.life_hint')}
          </span>
        </div>
      </div>

      {!isEdit && (
        <div className="bg-[var(--bg-sunken)]/50 p-4 rounded-lg border border-[var(--border-hair)]">
          <label className="flex items-center space-x-2 cursor-pointer mb-3">
            <input
              type="checkbox"
              checked={createTransaction}
              onChange={e => setCreateTransaction(e.target.checked)}
              className="rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
            />
            <span className="text-sm font-medium text-[var(--text-1)]">
              {t('assets.form.purchase_tx')}
            </span>
          </label>
          {createTransaction && (
            <div>
              <select
                value={paymentAccountId}
                onChange={e => setPaymentAccountId(e.target.value)}
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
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
      )}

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
          {t('common.save')}
        </button>
      </div>
    </form>
  );
};