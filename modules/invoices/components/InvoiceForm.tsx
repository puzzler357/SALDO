import React, { useState, useEffect, useRef } from 'react';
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
import { Dialog } from '../../../components/primitives/Dialog';
import { useNotification } from '../../../context/NotificationContext';
import { newId } from '../../../utils/id';
import { addDays, isAutoDocumentNumber, isISODate, nextDocumentNumber, todayISO } from '../../../utils/dates';

interface InvoiceFormProps {
  onSave: (invoice: Omit<Invoice, 'id' | 'status'>) => void;
  onCancel: () => void;
}

export const InvoiceForm: React.FC<InvoiceFormProps> = ({ onSave, onCancel }) => {
  const { t } = useLanguage();
  const { notify } = useNotification();
  const { settings, warehouses, contacts, projects, invoices } = useAccounting();
  const [pendingItem, setPendingItem] = useState<InvoiceItem | null>(null);
  const [stockWarnMsg, setStockWarnMsg] = useState('');
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);

  const [customerName, setCustomerName] = useState('');
  const [contactId, setContactId] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const customerRef = useRef<HTMLDivElement>(null);
  const [date, setDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState(addDays(todayISO(), 7));
  // Сквозная нумерация в пределах года даты счёта: INV-2027-0001, …
  const nextNumber = (forDate: string) => nextDocumentNumber('INV', forDate, invoices.map(i => i.number));
  const [invNumber, setInvNumber] = useState(() => nextNumber(todayISO()));
  /** Смена даты на другой год перенумеровывает счёт, если номер не правили руками. */
  const handleDateChange = (value: string) => {
    setDate(value);
    if (isISODate(value) && isAutoDocumentNumber('INV', invNumber) && invNumber.slice(4, 8) !== value.slice(0, 4)) {
      setInvNumber(nextNumber(value));
    }
  };
  const [warehouseId, setWarehouseId] = useState('');
  const [projectId, setProjectId] = useState('');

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

  const customers = contacts.filter(c => c.type === 'CUSTOMER' || c.type === 'BOTH');
  const filteredCustomers = customerName.trim()
    ? customers.filter(c => c.name.toLowerCase().includes(customerName.toLowerCase()))
    : customers;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (customerRef.current && !customerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleAddItem = () => {
    if (!selectedItemId) return;
    const invItem = inventory.find((item) => item.id === selectedItemId);
    if (!invItem) return;

    const available = invItem.stockByLocation?.[warehouseId] || 0;
    const newItem: InvoiceItem = {
      id: newId(),
      inventoryItemId: invItem.id,
      description: invItem.name,
      quantity: qty,
      unitPrice: price,
      total: qty * price,
    };

    if (available < qty) {
      setPendingItem(newItem);
      setStockWarnMsg(`На складе доступно только ${available} ед. товара «${invItem.name}». Добавить всё равно?`);
      return;
    }

    setItems(prev => [...prev, newItem]);
    setSelectedItemId('');
    setQty(1);
    setPrice(0);
  };

  const confirmAddItem = () => {
    if (!pendingItem) return;
    setItems(prev => [...prev, pendingItem]);
    setPendingItem(null);
    setStockWarnMsg('');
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
      notify(t('invoices.error.required') || 'Заполните клиента и добавьте товары', 'warning');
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
      contactId: contactId || undefined,
      projectId: projectId || undefined,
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
    <>
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label={t('invoices.form.customer')} required>
          <div ref={customerRef} className="relative">
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => { setCustomerName(e.target.value); setContactId(''); setShowSuggestions(true); }}
              onFocus={() => setShowSuggestions(true)}
              placeholder={t('invoices.form.customer')}
              className="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border border-[var(--border-hair)] px-3 text-sm text-[var(--text-1)] placeholder:text-[var(--text-3)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
            />
            {showSuggestions && filteredCustomers.length > 0 && (
              <ul className="absolute z-50 mt-1 w-full rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] shadow-lg max-h-48 overflow-y-auto">
                {filteredCustomers.map(c => (
                  <li
                    key={c.id}
                    onMouseDown={() => { setCustomerName(c.name); setContactId(c.id); setShowSuggestions(false); }}
                    className="cursor-pointer px-3 py-2.5 text-sm text-[var(--text-1)] hover:bg-[var(--bg-sunken)] flex items-center gap-2"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--iris)] shrink-0" />
                    {c.name}
                  </li>
                ))}
              </ul>
            )}
          </div>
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
            onChange={(e) => handleDateChange(e.target.value)}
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

        <Field label={t('invoices.form.warehouse')} required>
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

        {projects.length > 0 && (
          <Field label="Проект (необязательно)">
            <Select
              value={projectId || '__none'}
              onValueChange={(value) => setProjectId(value === '__none' ? '' : value)}
              options={[
                { value: '__none', label: 'Без проекта' },
                ...projects.map((p) => ({ value: p.id, label: `${p.number} — ${p.name}` })),
              ]}
              triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
            />
          </Field>
        )}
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

      {/* Добавленные позиции — всегда видны */}
      <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-4 py-2 bg-[var(--bg-sunken)] text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] flex justify-between items-center">
          <span>{t('common.description')}</span>
          <span>{items.length > 0 ? `${items.length} поз.` : ''}</span>
        </div>
        {items.length === 0 ? (
          <div className="py-6 text-center text-sm text-[var(--text-3)]">
            Добавьте товары выше
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-hair)]">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-2 px-4 py-2.5 hover:bg-[var(--bg-sunken)]/50 transition-colors">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--text-1)] truncate">{item.description}</div>
                  <div className="text-xs text-[var(--text-3)]">{item.quantity} × {formatCurrency(item.unitPrice)}</div>
                </div>
                <div className="text-sm font-bold text-[var(--text-1)] shrink-0">{formatCurrency(item.total)}</div>
                <button
                  type="button"
                  onClick={() => handleRemoveItem(item.id)}
                  className="p-1.5 rounded text-[var(--text-3)] hover:text-[var(--coral)] hover:bg-[color:var(--coral)]/10 transition-colors shrink-0"
                  title={t('common.delete')}
                >
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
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

    <Dialog
      open={!!pendingItem}
      onOpenChange={(open) => { if (!open) { setPendingItem(null); setStockWarnMsg(''); } }}
      title="Недостаточно на складе"
      description={stockWarnMsg}
    >
      <div className="flex justify-end gap-3 mt-2">
        <button
          onClick={() => { setPendingItem(null); setStockWarnMsg(''); }}
          className="px-4 py-2 rounded-lg text-sm font-medium text-[var(--text-2)] hover:bg-[var(--bg-sunken)] transition-colors"
        >
          {t('common.cancel')}
        </button>
        <button
          onClick={confirmAddItem}
          className="px-4 py-2 rounded-lg text-sm font-medium bg-[var(--amber,#f59e0b)] text-white hover:opacity-90 transition-opacity"
        >
          Добавить всё равно
        </button>
      </div>
    </Dialog>
    </>
  );
};
