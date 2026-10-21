import React, { useState, useEffect } from 'react';
import { PurchaseOrder, BillItem, Contact, InventoryItem } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Icon } from '../../../components/Icons';
import { formatCurrency } from '../../../utils/formatters';
import { useAccounting } from '../../../context/AccountingContext';
import { InventoryDB } from '../../../db/helpers';
import { Field } from '../../../components/Field';
import { Input } from '../../../components/Input';
import { Select } from '../../../components/primitives';
import { newId } from '../../../utils/id';
import { addDays, isAutoDocumentNumber, isISODate, nextDocumentNumber, todayISO } from '../../../utils/dates';

interface PurchaseOrderFormProps {
  onSave: (po: Omit<PurchaseOrder, 'id'>) => void;
  onCancel: () => void;
  contacts: Contact[];
}

export const PurchaseOrderForm: React.FC<PurchaseOrderFormProps> = ({ onSave, onCancel, contacts }) => {
  const { t } = useLanguage();
  const { warehouses, purchaseOrders } = useAccounting();
  const [items, setItems] = useState<BillItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [date, setDate] = useState(todayISO());
  const [expectedDate, setExpectedDate] = useState(addDays(todayISO(), 7));
  // Сквозная нумерация в пределах года даты заказа: ЗП-2027-0001, …
  const nextNumber = (forDate: string) => nextDocumentNumber('ЗП', forDate, purchaseOrders.map(p => p.number));
  const [poNumber, setPoNumber] = useState(() => nextNumber(todayISO()));
  const handleDateChange = (value: string) => {
    setDate(value);
    if (isISODate(value) && isAutoDocumentNumber('ЗП', poNumber) && poNumber.slice(3, 7) !== value.slice(0, 4)) {
      setPoNumber(nextNumber(value));
    }
  };
  const [warehouseId, setWarehouseId] = useState('');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(0);
  const [taxRate, setTaxRate] = useState(0);

  const suppliers = contacts.filter((contact) => contact.type === 'SUPPLIER' || contact.type === 'BOTH');

  useEffect(() => {
    const loadInventory = async () => {
      const items = await InventoryDB.getAll();
      setInventory(items);
    };

    loadInventory();

    if (warehouses.length > 0) {
      const defaultWarehouse = warehouses.find((warehouse) => warehouse.isDefault);
      setWarehouseId(defaultWarehouse ? defaultWarehouse.id : warehouses[0].id);
    }
  }, [warehouses]);

  const handleAddItem = () => {
    const invItem = inventory.find((item) => item.id === selectedItemId);
    if (!invItem) return;

    const newItem: BillItem = {
      id: newId(),
      type: 'PRODUCT',
      inventoryItemId: invItem.id,
      description: invItem.name,
      quantity: qty,
      unitPrice: price,
      total: qty * price,
    };

    setItems([...items, newItem]);
    setQty(1);
    setPrice(0);
    setSelectedItemId('');
  };

  const handleRemoveItem = (id: string) => {
    setItems(items.filter((item) => item.id !== id));
  };

  const handleInventorySelect = (id: string) => {
    setSelectedItemId(id);
    const item = inventory.find((inventoryItem) => inventoryItem.id === id);
    if (item) {
      setPrice(item.averageCost);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId || items.length === 0) return;

    const supplier = contacts.find((contact) => contact.id === supplierId);
    const subtotalAmt = items.reduce((sum, item) => sum + item.total, 0);
    const taxAmt = Math.round(subtotalAmt * taxRate) / 100;

    onSave({
      number: poNumber,
      date,
      expectedDate,
      supplierName: supplier?.name || t('common.unknown'),
      contactId: supplierId,
      warehouseId,
      items,
      subtotal: subtotalAmt,
      taxAmount: taxAmt,
      taxRate,
      total: subtotalAmt + taxAmt,
      status: 'SENT',
    });
  };

  const subtotal = items.reduce((sum, item) => sum + item.total, 0);
  const taxAmount = Math.round(subtotal * taxRate) / 100;
  const total = subtotal + taxAmount;

  const TAX_RATES = [0, 8, 10, 12, 15, 18, 20];

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t('purchases.supplier')} required>
          <Select
            value={supplierId || '__none'}
            onValueChange={(value) => setSupplierId(value === '__none' ? '' : value)}
            options={[
              { value: '__none', label: t('purchases.form.select_supplier') },
              ...suppliers.map((supplier) => ({ value: supplier.id, label: supplier.name })),
            ]}
            triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
          />
        </Field>

        <Field label={t('purchases.form.po_number')} required>
          <Input
            type="text"
            required
            value={poNumber}
            onChange={(e) => setPoNumber(e.target.value)}
            inputClassName="font-mono"
          />
        </Field>

        <Field label={t('purchases.form.order_date')} required>
          <Input
            type="date"
            required
            value={date}
            onChange={(e) => handleDateChange(e.target.value)}
          />
        </Field>

        <Field label={t('purchases.form.expected_delivery')} required>
          <Input
            type="date"
            required
            value={expectedDate}
            onChange={(e) => setExpectedDate(e.target.value)}
          />
        </Field>
      </div>

      <Field label={t('purchases.form.target_warehouse')} required>
        <Select
          value={warehouseId || '__none'}
          onValueChange={(value) => setWarehouseId(value === '__none' ? '' : value)}
          options={[
            { value: '__none', label: t('purchases.form.target_warehouse') },
            ...warehouses.map((warehouse) => ({ value: warehouse.id, label: warehouse.name })),
          ]}
          triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
        />
      </Field>

      <Field label="Ставка НДС">
        <div className="flex flex-wrap gap-2">
          {TAX_RATES.map(rate => (
            <button
              key={rate}
              type="button"
              onClick={() => setTaxRate(rate)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold border transition-colors ${
                taxRate === rate
                  ? 'bg-[var(--iris)] text-white border-[var(--iris)]'
                  : 'bg-[var(--bg-sunken)] text-[var(--text-2)] border-[var(--border-hair)] hover:text-[var(--text-1)]'
              }`}
            >
              {rate}%
            </button>
          ))}
        </div>
      </Field>

      <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t('purchases.type.product')} required className="flex-1 min-w-[200px]">
            <Select
              value={selectedItemId || '__none'}
              onValueChange={(value) => handleInventorySelect(value === '__none' ? '' : value)}
              options={[
                { value: '__none', label: t('purchases.form.select_item') },
                ...inventory.map((item) => ({ value: item.id, label: `${item.name} (${item.sku})` })),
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

          <Field label={t('purchases.form.unit_price')} className="w-28">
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

      <div className="max-h-64 overflow-auto rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)]">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-[var(--bg-sunken)] text-xs uppercase text-[var(--text-3)]">
            <tr>
              <th className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('common.description')}</th>
              <th className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('common.quantity')}</th>
              <th className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('common.price')}</th>
              <th className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('common.total')}</th>
              <th className="w-10 px-4 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hair)]">
            {items.map((item) => (
              <tr key={item.id}>
                <td className="px-4 py-2 text-[var(--text-1)]">
                  {item.description}
                  <span className="ml-2 text-xs text-[var(--text-3)]">x{item.quantity}</span>
                </td>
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
          </tbody>
        </table>
      </div>

      <div className="flex items-end justify-between border-t border-[var(--border-hair)] pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-[var(--border-hair)] bg-transparent px-4 py-2 text-[var(--text-2)] hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]"
        >
          {t('common.cancel')}
        </button>
        <div className="text-right space-y-1">
          <div className="flex justify-between gap-8 text-sm text-[var(--text-2)]">
            <span>{t('pos.subtotal')}:</span>
            <span>{formatCurrency(subtotal)}</span>
          </div>
          {taxRate > 0 && (
            <div className="flex justify-between gap-8 text-sm text-[var(--text-2)]">
              <span>НДС {taxRate}%:</span>
              <span>{formatCurrency(taxAmount)}</span>
            </div>
          )}
          <div className="text-2xl font-bold text-[var(--text-1)] pt-2 border-t border-[var(--border-hair)]">
            {formatCurrency(total)}
          </div>
          <button
            type="submit"
            className="mt-2 rounded-lg bg-[var(--iris)] px-6 py-2 font-medium text-white shadow-sm hover:brightness-105"
          >
            {t('purchases.form.submit_order')}
          </button>
        </div>
      </div>
    </form>
  );
};