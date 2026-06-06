import React, { useState, useEffect } from 'react';
import { Invoice, InvoiceItem, InventoryItem } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Icon } from '../../../components/Icons';
import { formatCurrency } from '../../../utils/formatters';
import { useAccounting } from '../../../context/AccountingContext';
import { InventoryDB } from '../../../db/helpers';
import { Field } from '../../../components/Field';
import { Input } from '../../../components/Input';
import { Button } from '../../../components/Button';
import { Select } from '../../../components/primitives';

interface InvoiceFormProps {
  onSave: (invoice: Omit<Invoice, 'id' | 'status'>) => void;
  onCancel: () => void;
}

export const InvoiceForm: React.FC<InvoiceFormProps> = ({ onSave, onCancel }) => {
  const { t } = useLanguage();
  const { settings, warehouses } = useAccounting();
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);

  const [customerName, setCustomerName] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
  const [invNumber, setInvNumber] = useState(`INV-${Date.now().toString().slice(-6)}`);
  const [warehouseId, setWarehouseId] = useState('');

  const [isTaxable, setIsTaxable] = useState(false);
  const [taxRate, setTaxRate] = useState(0);

  const [selectedItemId, setSelectedItemId] = useState('');
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(0);

  useEffect(() => {
    const loadInventory = async () => {
      const items = await InventoryDB.getAll();
      setInventory(items);
    };

    loadInventory();

    if (settings.defaultTaxRate > 0) {
      setTaxRate(settings.defaultTaxRate);
      setIsTaxable(true);
    }

    if (warehouses.length > 0) {
      const defaultWarehouse = warehouses.find((warehouse) => warehouse.isDefault);
      setWarehouseId(defaultWarehouse ? defaultWarehouse.id : warehouses[0].id);
    }
  }, [settings.defaultTaxRate, warehouses]);

  const handleAddItem = () => {
    if (!selectedItemId) return;
    const invItem = inventory.find((item) => item.id === selectedItemId);
    if (!invItem) return;

    const available = invItem.stockByLocation?.[warehouseId] || 0;
    if (available < qty) {
      if (!confirm(`Warning: Only ${available} available at this warehouse. Continue?`)) {
        return;
      }
    }

    const newItem: InvoiceItem = {
      id: Date.now().toString(),
      inventoryItemId: invItem.id,
      description: invItem.name,
      quantity: qty,
      unitPrice: price,
      total: qty * price,
    };

    setItems([...items, newItem]);
    setSelectedItemId('');
    setQty(1);
    setPrice(0);
  };

  const handleRemoveItem = (id: string) => {
    setItems(items.filter((item) => item.id !== id));
  };

  const handleInventorySelect = (id: string) => {
    setSelectedItemId(id);
    const item = inventory.find((inventoryItem) => inventoryItem.id === id);
    if (item) {
      setPrice(item.salesPrice);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName || items.length === 0) {
      alert(t('invoices.error.required'));
      return;
    }

    const subtotal = items.reduce((sum, item) => sum + item.total, 0);
    const finalTaxRate = isTaxable ? taxRate : 0;
    const taxAmount = subtotal * (finalTaxRate / 100);
    const total = subtotal + taxAmount;

    onSave({
      number: invNumber,
      date,
      dueDate,
      customerName,
      warehouseId,
      items,
      subtotal,
      taxAmount,
      taxRate: finalTaxRate,
      total,
      notes: '',
    });
  };

  const subtotal = items.reduce((sum, item) => sum + item.total, 0);
  const taxAmount = subtotal * (taxRate / 100);
  const grandTotal = subtotal * (isTaxable ? (1 + taxRate / 100) : 1);

  return (
    <form onSubmit={handleSubmit} className="flex h-full flex-col space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label={t('invoices.form.customer')} required>
          <Input
            type="text"
            required
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Ex: Customer Name"
          />
        </Field>

        <Field label={t('invoices.table.number')} required>
          <Input
            type="text"
            required
            value={invNumber}
            onChange={(e) => setInvNumber(e.target.value)}
            inputClassName="font-mono"
          />
        </Field>

        <Field label={t('common.date')} required>
          <Input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>

        <Field label={t('purchases.table.due')} required>
          <Input
            type="date"
            required
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </Field>

        <Field label={t('invoices.form.warehouse')} required className="md:col-span-2">
          <Select
            value={warehouseId || '__none'}
            onValueChange={(value) => setWarehouseId(value === '__none' ? '' : value)}
            options={[
              { value: '__none', label: t('invoices.form.warehouse') },
              ...warehouses.map((warehouse) => ({ value: warehouse.id, label: warehouse.name })),
            ]}
            triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
          />
        </Field>
      </div>

      <div className="flex items-center gap-4 rounded-xl border border-[var(--border-hair)] bg-[var(--bg-sunken)] p-3">
        <label className="flex cursor-pointer items-center">
          <input
            type="checkbox"
            checked={isTaxable}
            onChange={(e) => setIsTaxable(e.target.checked)}
            className="rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
          />
          <span className="ml-2 text-sm font-medium text-[var(--text-1)]">{t('invoices.form.tax')}</span>
        </label>

        {isTaxable && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-[var(--text-2)]">{t('accounting.form.rate')}:</span>
            <Input
              type="number"
              min="0"
              max="100"
              value={taxRate}
              onChange={(e) => setTaxRate(Number(e.target.value))}
              containerClassName="w-20"
              inputClassName="text-center font-mono"
            />
            <span className="text-sm text-[var(--text-2)]">%</span>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-4">
        <h4 className="mb-3 text-sm font-semibold text-[var(--text-1)]">{t('inventory.add')}</h4>
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t('inventory.stock_card')} className="min-w-[240px] flex-1">
            <Select
              value={selectedItemId || '__none'}
              onValueChange={(value) => handleInventorySelect(value === '__none' ? '' : value)}
              options={[
                { value: '__none', label: `${t('cmd.footer.select')}...` },
                ...inventory.map((item) => ({
                  value: item.id,
                  label: `${item.name} (${item.stockByLocation?.[warehouseId] || 0} ${item.unit})`,
                })),
              ]}
              triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
            />
          </Field>

          <Field label={t('common.quantity')} className="w-20">
            <Input
              type="number"
              min="1"
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              inputClassName="text-center font-mono"
            />
          </Field>

          <Field label={t('common.price')} className="w-28">
            <Input
              type="number"
              min="0"
              value={price}
              onChange={(e) => setPrice(Number(e.target.value))}
              inputClassName="font-mono"
            />
          </Field>

          <button
            type="button"
            onClick={handleAddItem}
            className="flex h-[48px] items-center justify-center rounded-lg bg-[color:rgba(91,107,255,0.14)] px-4 py-2 text-[var(--iris)] transition-colors hover:bg-[color:rgba(91,107,255,0.2)]"
          >
            <Icon name="plus" className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="max-h-64 flex-1 overflow-auto rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)]">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-[var(--bg-sunken)] text-xs uppercase text-[var(--text-3)]">
            <tr>
              <th className="px-4 py-2">{t('common.description')}</th>
              <th className="px-4 py-2 text-right">{t('common.quantity')}</th>
              <th className="px-4 py-2 text-right">{t('common.price')}</th>
              <th className="px-4 py-2 text-right">{t('common.total')}</th>
              <th className="w-10 px-4 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hair)]">
            {items.map((item) => (
              <tr key={item.id}>
                <td className="px-4 py-2 text-[var(--text-1)]">{item.description}</td>
                <td className="px-4 py-2 text-right text-[var(--text-1)]">{item.quantity}</td>
                <td className="px-4 py-2 text-right text-[var(--text-1)]">{formatCurrency(item.unitPrice)}</td>
                <td className="px-4 py-2 text-right font-medium text-[var(--text-1)]">{formatCurrency(item.total)}</td>
                <td className="px-4 py-2 text-center">
                  <button onClick={() => handleRemoveItem(item.id)} className="text-[var(--coral)] hover:brightness-110" type="button">
                    <Icon name="close" className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-[var(--text-3)]">
                  {t('common.no_items')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-end justify-between border-t border-[var(--border-hair)] pt-4">
        <Button type="button" onClick={onCancel} variant="ghost">
          {t('common.cancel')}
        </Button>

        <div className="space-y-1 text-right">
          <div className="flex justify-between gap-8 text-sm text-[var(--text-2)]">
            <span>{t('pos.subtotal')}:</span>
            <span>{formatCurrency(subtotal)}</span>
          </div>
          {isTaxable && (
            <div className="flex justify-between gap-8 text-sm text-[var(--text-2)]">
              <span>{t('pos.tax')} ({taxRate}%):</span>
              <span>{formatCurrency(taxAmount)}</span>
            </div>
          )}
          <div className="border-t border-[var(--border-hair)] pt-2 text-2xl font-bold text-[var(--text-1)]">
            {formatCurrency(grandTotal)}
          </div>
          <Button type="submit" variant="primary" className="mt-2">
            {t('common.save')}
          </Button>
        </div>
      </div>
    </form>
  );
};
