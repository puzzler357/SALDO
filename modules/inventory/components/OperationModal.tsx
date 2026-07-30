import React, { useState } from 'react';
import { InventoryItem, InventoryOperationType, Account } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { formatCurrency } from '../../../utils/formatters';
import { Field } from '../../../components/Field';
import { Input } from '../../../components/Input';
import { Select } from '../../../components/primitives';

interface OperationModalProps {
  item: InventoryItem;
  operation: InventoryOperationType;
  accounts: Account[];
  onConfirm: (data: { quantity: number; accountId: string; date: string; notes?: string }) => void | Promise<void>;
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
      quantity: Number(qty),
      accountId,
      date: new Date().toISOString(),
      notes: undefined
    });
  };

  const total = Number(qty) * Number(unitPrice);
  const isPurchase = operation === 'PURCHASE';

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="rounded-2xl border border-[var(--border-hair)] bg-[var(--bg-sunken)] p-4">
        <div className="mb-1 text-sm text-[var(--text-3)]">{t('inventory.stock_card')}</div>
        <div className="font-semibold text-[var(--text-1)]">{item.sku} - {item.name}</div>
        <div className="mt-1 flex justify-between text-sm text-[var(--text-2)]">
          <span>{t('inventory.table.quantity')}: {item.quantity} {item.unit}</span>
          <span>{t('inventory.table.cost')}: {formatCurrency(item.averageCost)}</span>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t('inventory.modal.qty')} required>
          <Input
            type="number"
            min="1"
            required
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            leadingIcon="hash"
            inputClassName="font-mono"
          />
        </Field>
        <Field label={`${t('inventory.table.price')} (${t('common.unit')})`} required>
          <Input
            type="number"
            min="0.01"
            step="0.01"
            required
            value={unitPrice}
            onChange={(e) => setUnitPrice(e.target.value)}
            leadingIcon="money"
            inputClassName="font-mono"
          />
        </Field>
      </div>

      <Field label={t('inventory.modal.account')} required>
        <Select
          value={accountId || '__none'}
          onValueChange={(value) => setAccountId(value === '__none' ? '' : value)}
          options={[
            { value: '__none', label: `${t('cmd.footer.select')}...` },
            ...paymentAccounts.map((acc) => ({ value: acc.id, label: `${acc.name} (${formatCurrency(acc.balance)})` })),
          ]}
          triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
        />
        <p className="text-xs text-[var(--text-3)]">
          {isPurchase ? t('accounting.credit') : t('accounting.debit')}
        </p>
      </Field>

      <div className="flex items-center justify-between border-t border-[var(--border-hair)] pt-4">
        <div className="text-lg font-semibold text-[var(--text-1)]">
          {formatCurrency(total)}
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[var(--border-hair)] bg-transparent px-4 py-2 text-sm font-medium text-[var(--text-2)] transition-colors hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className={`rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors ${
              isPurchase ? 'bg-[var(--mint)] hover:brightness-105' : 'bg-[var(--iris)] hover:brightness-105'
            }`}
          >
            {t('common.confirm')}
          </button>
        </div>
      </div>
    </form>
  );
};