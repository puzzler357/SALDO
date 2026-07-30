import React, { useState } from 'react';
import { InventoryItem, Warehouse } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Field } from '../../../components/Field';
import { Input } from '../../../components/Input';
import { Select } from '../../../components/primitives';

interface TransferModalProps {
  item: InventoryItem;
  warehouses: Warehouse[];
  onConfirm: (data: { fromWarehouseId: string; toWarehouseId: string; quantity: number }) => void | Promise<void>;
  onCancel: () => void;
}

export const TransferModal: React.FC<TransferModalProps> = ({ item, warehouses, onConfirm, onCancel }) => {
  const { t } = useLanguage();
  const [fromWhId, setFromWhId] = useState('');
  const [toWhId, setToWhId] = useState('');
  const [qty, setQty] = useState(1);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromWhId || !toWhId || fromWhId === toWhId || qty <= 0) return;
    onConfirm({ fromWarehouseId: fromWhId, toWarehouseId: toWhId, quantity: qty });
  };

  const currentStock = fromWhId ? (item.stockByLocation?.[fromWhId] || 0) : 0;

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="rounded-2xl border border-[var(--border-hair)] bg-[var(--bg-sunken)] p-4">
        <h4 className="font-semibold text-[var(--text-1)]">{item.name}</h4>
        <div className="mt-1 text-sm text-[var(--text-2)]">
          {t('inventory.table.quantity')}: {item.quantity} {item.unit}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t('inventory.transfer.source')} required>
          <Select
            value={fromWhId || '__none'}
            onValueChange={(value) => setFromWhId(value === '__none' ? '' : value)}
            options={[
              { value: '__none', label: `${t('cmd.footer.select')}...` },
              ...warehouses.map((w) => ({ value: w.id, label: `${w.name} (${item.stockByLocation?.[w.id] || 0})` })),
            ]}
            triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
          />
        </Field>
        <Field label={t('inventory.transfer.dest')} required>
          <Select
            value={toWhId || '__none'}
            onValueChange={(value) => setToWhId(value === '__none' ? '' : value)}
            options={[
              { value: '__none', label: `${t('cmd.footer.select')}...` },
              ...warehouses
                .filter((w) => w.id !== fromWhId)
                .map((w) => ({ value: w.id, label: `${w.name} (${item.stockByLocation?.[w.id] || 0})` })),
            ]}
            triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
          />
        </Field>
      </div>

      <Field label={t('inventory.modal.qty')} required>
        <Input
          type="number"
          min="1"
          max={currentStock}
          value={qty}
          onChange={(e) => setQty(Number(e.target.value))}
          leadingIcon="hash"
          inputClassName="font-mono"
        />
        {fromWhId && (
          <div className="text-right text-xs text-[var(--text-3)]">
            Max: {currentStock}
          </div>
        )}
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
          className="rounded-lg bg-[var(--iris)] px-4 py-2 text-sm font-medium text-white transition-colors hover:brightness-105"
        >
          {t('inventory.transfer')}
        </button>
      </div>
    </form>
  );
};