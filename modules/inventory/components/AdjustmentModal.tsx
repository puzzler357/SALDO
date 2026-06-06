import React, { useState, useEffect } from 'react';
import { InventoryItem, Warehouse, Account } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { formatCurrency } from '../../../utils/formatters';
import { Field } from '../../../components/Field';
import { Input } from '../../../components/Input';
import { Select } from '../../../components/primitives';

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
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="rounded-2xl border border-[var(--border-hair)] bg-[var(--bg-sunken)] p-4">
        <h4 className="text-lg font-semibold text-[var(--text-1)]">{item.name}</h4>
        <div className="font-mono text-sm text-[var(--text-3)]">{item.sku}</div>
        <div className="mt-2 text-sm text-[var(--text-2)]">{t('inventory.table.cost')}: {formatCurrency(item.averageCost)}</div>
      </div>

      <Field label={t('inventory.location')} required>
        <Select
          value={warehouseId || '__none'}
          onValueChange={(value) => setWarehouseId(value === '__none' ? '' : value)}
          options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
          triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
        />
      </Field>

      <div className="grid gap-4 md:grid-cols-2 md:items-end">
        <div>
          <span className="mb-1 block text-sm font-medium text-[var(--text-2)]">{t('inventory.table.quantity')}</span>
          <div className="w-full rounded-xl border border-[var(--border-hair)] bg-[var(--bg-sunken)] px-4 py-3 font-mono text-sm text-[var(--text-3)]">
            {currentQty} {item.unit}
          </div>
        </div>
        <Field label={t('inventory.adjust.actual')} required>
          <Input
            type="number"
            required
            value={newQty}
            onChange={(e) => setNewQty(e.target.value)}
            leadingIcon="hash"
            inputClassName="font-mono font-semibold"
          />
        </Field>
      </div>

      <div className={`flex items-center justify-between rounded-2xl border p-3 ${diff < 0 ? 'border-[color:var(--coral)]/35 bg-[color:var(--coral)]/12 text-[var(--coral)] dark:border-[color:var(--coral)]/40 dark:bg-[color:var(--coral)]/20 dark:text-[var(--coral)]' : diff > 0 ? 'border-[color:var(--mint)]/35 bg-[color:var(--mint)]/12 text-[var(--mint)] dark:border-[color:var(--mint)]/40 dark:bg-[color:var(--mint)]/20 dark:text-[var(--mint)]' : 'border-[var(--border-hair)] bg-[var(--bg-sunken)] text-[var(--text-3)]'}`}>
        <span className="font-bold text-sm">{t('inventory.adjust.diff')}: {diff > 0 ? '+' : ''}{diff} {item.unit}</span>
        <span className="font-mono text-sm">{formatCurrency(Math.abs(valueDiff))}</span>
      </div>

      <Field label={t('inventory.adjust.account')} required>
        <Select
          value={accountId || '__none'}
          onValueChange={(value) => setAccountId(value === '__none' ? '' : value)}
          options={[
            { value: '__none', label: `${t('cmd.footer.select')}...` },
            ...adjustmentAccounts.map((a) => ({ value: a.id, label: `${a.name} (${a.type})` })),
          ]}
          triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
        />
        <p className="text-xs text-[var(--text-3)]">
          {diff < 0 ? t('accounting.type.expense') : t('accounting.type.revenue')}
        </p>
      </Field>

      <Field label={t('inventory.adjust.reason')} required>
        <Input
          type="text"
          required
          placeholder="..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>

      <div className="flex justify-end gap-3 border-t border-[var(--border-hair)] pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-[var(--border-hair)] bg-transparent px-4 py-2 text-sm font-medium text-[var(--text-2)] transition-colors hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          disabled={diff === 0}
          className="rounded-lg bg-[var(--iris)] px-4 py-2 text-sm font-medium text-white transition-colors hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t('common.confirm')}
        </button>
      </div>
    </form>
  );
};