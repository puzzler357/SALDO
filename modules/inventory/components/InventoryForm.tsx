import React, { useState } from 'react';
import { InventoryItem, Account, Warehouse } from '../../../types';
import type { StockReceipt } from '../../../context/AccountingContext';
import { useLanguage } from '../../../context/LanguageContext';
import { Field } from '../../../components/Field';
import { Input } from '../../../components/Input';
import { Select } from '../../../components/primitives';

interface InventoryFormProps {
  onSave: (data: Omit<InventoryItem, 'id'>, receipt?: StockReceipt) => void;
  onCancel: () => void;
  warehouses: Warehouse[];
  /** Счета, которыми можно оплатить начальное количество (без счёта запасов). */
  sourceAccounts: Account[];
}

export const InventoryForm: React.FC<InventoryFormProps> = ({ onSave, onCancel, warehouses, sourceAccounts }) => {
  const { t } = useLanguage();
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id || '');
  const [accountId, setAccountId] = useState('');
  const [error, setError] = useState('');
  const [formData, setFormData] = useState({
    sku: '',
    name: '',
    unit: 'шт',
    quantity: '',
    averageCost: '',
    salesPrice: '',
    category: ''
  });

  const categories = ['Электроника', 'Мебель', 'Офисные принадлежности', 'Сырье', 'Готовая продукция', 'Услуги'];

  const hasOpeningQuantity = (Number(formData.quantity) || 0) > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (hasOpeningQuantity && !warehouseId) { setError(t('inventory.error.receipt_warehouse')); return; }
    if (hasOpeningQuantity && !accountId) { setError(t('inventory.error.receipt_account')); return; }
    setError('');
    onSave({
      sku: formData.sku,
      name: formData.name,
      unit: formData.unit,
      quantity: Number(formData.quantity) || 0,
      averageCost: Number(formData.averageCost) || 0,
      salesPrice: Number(formData.salesPrice) || 0,
      category: formData.category || 'Без категории'
    }, hasOpeningQuantity ? { warehouseId, accountId } : undefined);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t('inventory.table.sku')} required>
          <Input
            type="text"
            required
            value={formData.sku}
            onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
            placeholder="ITEM-001"
            leadingIcon="tag"
            inputClassName="font-mono"
          />
        </Field>

        <Field label={t('inventory.form.unit')} required>
          <Select
            value={formData.unit}
            onValueChange={(value) => setFormData({ ...formData, unit: value })}
            options={[
              { value: 'шт', label: 'Шт (Pcs)' },
              { value: 'кг', label: 'Кг (Kg)' },
              { value: 'м', label: 'Метр (m)' },
              { value: 'м²', label: 'М² (m²)' },
              { value: 'м³', label: 'М³ (m³)' },
              { value: 'л', label: 'Литр (L)' },
              { value: 'кор', label: 'Коробка (Box)' },
              { value: 'компл', label: 'Комплект (Set)' },
            ]}
            triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
          />
        </Field>
      </div>

      <Field label={t('inventory.table.name')} required>
        <Input
          type="text"
          required
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder="Ex: MacBook Pro 14"
        />
      </Field>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t('common.quantity')}>
          <Input
            type="number"
            min="0"
            step="0.01"
            value={formData.quantity}
            onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
            placeholder="0"
            inputClassName="font-mono"
          />
        </Field>

        <Field label={t('inventory.table.cost')}>
          <Input
            type="number"
            min="0"
            step="0.01"
            value={formData.averageCost}
            onChange={(e) => setFormData({ ...formData, averageCost: e.target.value })}
            placeholder="0.00"
            leadingIcon="money"
            inputClassName="font-mono"
          />
        </Field>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t('inventory.form.category')}>
          <Input
            type="text"
            list="categories"
            value={formData.category}
            onChange={(e) => setFormData({ ...formData, category: e.target.value })}
            placeholder="..."
          />
          <datalist id="categories">
            {categories.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
        </Field>

        <Field label={t('inventory.table.price')}>
          <Input
            type="number"
            min="0"
            value={formData.salesPrice}
            onChange={(e) => setFormData({ ...formData, salesPrice: e.target.value })}
            placeholder="0.00"
            leadingIcon="money"
            inputClassName="font-mono"
          />
        </Field>
      </div>

      {hasOpeningQuantity && (
        <div className="space-y-4 rounded-2xl border border-[var(--border-hair)] bg-[var(--bg-sunken)] p-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={t('inventory.form.receipt_warehouse')} required>
              <Select
                value={warehouseId || '__none'}
                onValueChange={(v) => setWarehouseId(v === '__none' ? '' : v)}
                options={[
                  { value: '__none', label: `${t('cmd.footer.select')}...` },
                  ...warehouses.map(w => ({ value: w.id, label: w.name }))
                ]}
                triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-surface)] border-[var(--border-hair)] text-[var(--text-1)]"
              />
            </Field>
            <Field label={t('inventory.form.receipt_account')} required>
              <Select
                value={accountId || '__none'}
                onValueChange={(v) => setAccountId(v === '__none' ? '' : v)}
                options={[
                  { value: '__none', label: `${t('cmd.footer.select')}...` },
                  ...sourceAccounts.map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))
                ]}
                triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-surface)] border-[var(--border-hair)] text-[var(--text-1)]"
              />
            </Field>
          </div>
          <p className="text-xs text-[var(--text-3)]">{t('inventory.form.receipt_hint')}</p>
        </div>
      )}

      {error && <p className="text-sm text-[var(--coral)]">{error}</p>}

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
          {t('common.save')}
        </button>
      </div>
    </form>
  );
};