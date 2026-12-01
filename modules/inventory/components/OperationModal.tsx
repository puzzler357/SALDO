import React, { useState } from 'react';
import { InventoryItem, InventoryOperationType, Account, Warehouse } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { formatCurrency } from '../../../utils/formatters';
import { Field } from '../../../components/Field';
import { Input } from '../../../components/Input';
import { Select } from '../../../components/primitives';

interface OperationModalProps {
  item: InventoryItem;
  operation: InventoryOperationType;
  accounts: Account[];
  warehouses: Warehouse[];
  onConfirm: (data: { qty: number; unitPrice: number; accountId: string; warehouseId: string }) => void;
  onCancel: () => void;
}

export const OperationModal: React.FC<OperationModalProps> = ({ item, operation, accounts, warehouses, onConfirm, onCancel }) => {
  const { t } = useLanguage();
  const [qty, setQty] = useState<string>('');
  const [unitPrice, setUnitPrice] = useState<string>(operation === 'SALE' ? item.salesPrice.toString() : (item.averageCost > 0 ? item.averageCost.toString() : ''));
  const [accountId, setAccountId] = useState('');
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id || '');

  // Список счетов уже отобран вызывающим: для прихода — источники оплаты,
  // для продажи — счета, на которые поступают деньги.
  const paymentAccounts = accounts;
  const isPurchase = operation === 'PURCHASE';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qty || !unitPrice || !accountId || !warehouseId) return;
    onConfirm({ qty: Number(qty), unitPrice: Number(unitPrice), accountId, warehouseId });
  };

  const total = (Number(qty) || 0) * (Number(unitPrice) || 0);

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="rounded-2xl border border-[var(--border-hair)] bg-[var(--bg-sunken)] p-4">
        <div className="mb-1 text-sm text-[var(--text-3)]">{t('inventory.stock_card')}</div>
        <div className="font-semibold text-[var(--text-1)]">{item.sku} — {item.name}</div>
        <div className="mt-1 flex justify-between text-sm text-[var(--text-2)]">
          <span>{t('inventory.table.quantity')}: {item.quantity} {item.unit}</span>
          <span>{t('inventory.table.cost')}: {formatCurrency(item.averageCost)}</span>
        </div>
      </div>

      {/* Warehouse */}
      <Field label={t('inventory.location')} required>
        <Select
          value={warehouseId || '__none'}
          onValueChange={(v) => setWarehouseId(v === '__none' ? '' : v)}
          options={[
            { value: '__none', label: `${t('cmd.footer.select')}...` },
            ...warehouses.map(w => ({
              value: w.id,
              label: `${w.name} (${Math.round(((item.stockByLocation?.[w.id] ?? 0)) * 1000) / 1000} ${item.unit})`
            }))
          ]}
          triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
        />
      </Field>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label={`${t('inventory.modal.qty')} (${item.unit})`} required>
          <Input
            type="number"
            min="0.001"
            step="any"
            required
            placeholder="0"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            leadingIcon="hash"
            inputClassName="font-mono"
          />
        </Field>
        <Field label={`${t('inventory.table.price')} / ${item.unit}`} required>
          <Input
            type="number"
            min="0"
            step="any"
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
          onValueChange={(v) => setAccountId(v === '__none' ? '' : v)}
          options={[
            { value: '__none', label: `${t('cmd.footer.select')}...` },
            ...paymentAccounts.map(acc => ({ value: acc.id, label: `${acc.name} (${formatCurrency(acc.balance)})` })),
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
          <button type="button" onClick={onCancel}
            className="rounded-lg border border-[var(--border-hair)] bg-transparent px-4 py-2 text-sm font-medium text-[var(--text-2)] transition-colors hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]">
            {t('common.cancel')}
          </button>
          <button type="submit"
            className={`rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors ${isPurchase ? 'bg-[var(--mint)] hover:brightness-105' : 'bg-[var(--iris)] hover:brightness-105'}`}>
            {t('common.confirm')}
          </button>
        </div>
      </div>
    </form>
  );
};
