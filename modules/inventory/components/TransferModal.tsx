import React, { useState } from 'react';
import { InventoryItem, Warehouse } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Field } from '../../../components/Field';
import { Input } from '../../../components/Input';
import { Select } from '../../../components/primitives';

interface TransferModalProps {
  item: InventoryItem;
  warehouses: Warehouse[];
  onConfirm: (itemId: string, fromWhId: string, toWhId: string, qty: number) => void;
  onCancel: () => void;
}

const round3 = (n: number) => Math.round((isNaN(n) ? 0 : n) * 1000) / 1000;

export const TransferModal: React.FC<TransferModalProps> = ({ item, warehouses, onConfirm, onCancel }) => {
  const { t } = useLanguage();
  const [fromWhId, setFromWhId] = useState('');
  const [toWhId, setToWhId] = useState('');
  const [qty, setQty] = useState('');

  const currentStock = fromWhId ? round3(item.stockByLocation?.[fromWhId] || 0) : 0;
  const effectiveMax = Math.max(0, currentStock);
  const qtyNum = parseFloat(qty) || 0;

  const isNoStock = !!fromWhId && currentStock <= 0;
  const isOverMax = qtyNum > effectiveMax;
  const canSubmit = !!fromWhId && !!toWhId && fromWhId !== toWhId && qtyNum > 0 && !isNoStock && !isOverMax;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onConfirm(item.id, fromWhId, toWhId, qtyNum);
  };

  const setPercent = (pct: number) => {
    setQty(String(round3(effectiveMax * pct / 100)));
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Item info */}
      <div className="rounded-2xl border border-[var(--border-hair)] bg-[var(--bg-sunken)] p-4">
        <h4 className="font-semibold text-[var(--text-1)]">{item.name}</h4>
        <div className="mt-1 text-sm text-[var(--text-2)]">
          Остаток: {round3(item.quantity)} {item.unit}
        </div>
      </div>

      {/* Warehouses */}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t('inventory.transfer.source')} required>
          <Select
            value={fromWhId || '__none'}
            onValueChange={(value) => {
              setFromWhId(value === '__none' ? '' : value);
              setQty('');
            }}
            options={[
              { value: '__none', label: `${t('cmd.footer.select')}...` },
              ...warehouses.map((w) => ({
                value: w.id,
                label: `${w.name} (${round3(item.stockByLocation?.[w.id] || 0)} ${item.unit})`,
              })),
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
                .map((w) => ({
                  value: w.id,
                  label: `${w.name} (${round3(item.stockByLocation?.[w.id] || 0)} ${item.unit})`,
                })),
            ]}
            triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
          />
        </Field>
      </div>

      {/* Quantity */}
      <Field label={`${t('inventory.modal.qty')} (${item.unit})`} required>
        {isNoStock ? (
          <div className="rounded-xl border border-[var(--coral)]/40 bg-[var(--coral)]/10 px-4 py-3 text-sm text-[var(--coral)]">
            Недостаточно остатков на складе-источнике ({currentStock} {item.unit})
          </div>
        ) : (
          <>
            <Input
              type="number"
              min="0.001"
              max={effectiveMax || undefined}
              step="any"
              placeholder="0"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              leadingIcon="hash"
              trailingContent={
                <span className="pr-3 text-sm font-semibold text-[var(--text-2)] select-none">
                  {item.unit}
                </span>
              }
              inputClassName={`font-mono text-base ${isOverMax ? 'text-[var(--coral)]' : ''}`}
            />

            {fromWhId && (
              <div className="mt-2 flex items-center justify-between">
                {/* Quick-fill buttons */}
                <div className="flex gap-1.5">
                  {[25, 50, 75, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setPercent(pct)}
                      className="rounded-md border border-[var(--border-hair)] bg-[var(--bg-sunken)] px-2 py-0.5 text-xs font-medium text-[var(--text-2)] transition-colors hover:border-[var(--iris)] hover:text-[var(--iris)]"
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
                {/* Max hint */}
                <span className={`text-xs ${isOverMax ? 'font-semibold text-[var(--coral)]' : 'text-[var(--text-3)]'}`}>
                  {isOverMax
                    ? `Макс. ${effectiveMax} ${item.unit}`
                    : `Доступно: ${effectiveMax} ${item.unit}`}
                </span>
              </div>
            )}
          </>
        )}
      </Field>

      {/* Actions */}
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
          disabled={!canSubmit}
          className="rounded-lg bg-[var(--iris)] px-4 py-2 text-sm font-medium text-white transition-colors hover:brightness-105 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {t('inventory.transfer')}
        </button>
      </div>
    </form>
  );
};
