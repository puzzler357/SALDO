import React, { useState, useEffect } from 'react';
import { Bill, BillItem, BillItemType, Contact, InventoryItem, Account } from '../../../types';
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

interface BillFormProps {
  onSave: (bill: Omit<Bill, 'id' | 'status'>) => void;
  onCancel: () => void;
  contacts: Contact[];
  accounts: Account[]; // To pick expense accounts
}

export const BillForm: React.FC<BillFormProps> = ({ onSave, onCancel, contacts, accounts }) => {
  const { t } = useLanguage();
  const { warehouses, settings, bills } = useAccounting();
  const [items, setItems] = useState<BillItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  
  // Header
  const [supplierId, setSupplierId] = useState('');
  const [date, setDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState(addDays(todayISO(), 14));
  // Сквозная нумерация в пределах года даты счёта: СП-2027-0001, … Раньше год
  // брался по местным часам, а три цифры — из миллисекунд, и номера повторялись.
  const nextNumber = (forDate: string) => nextDocumentNumber('СП', forDate, bills.map(b => b.number));
  const [billNumber, setBillNumber] = useState(() => nextNumber(todayISO()));
  const handleDateChange = (value: string) => {
    setDate(value);
    if (isISODate(value) && isAutoDocumentNumber('СП', billNumber) && billNumber.slice(3, 7) !== value.slice(0, 4)) {
      setBillNumber(nextNumber(value));
    }
  };
  const [warehouseId, setWarehouseId] = useState('');

  // Tax
  const [isTaxable, setIsTaxable] = useState(false);
  const [taxRate, setTaxRate] = useState(0);

  // Item Input
  const [lineType, setLineType] = useState<BillItemType>('PRODUCT');
  const [selectedItemId, setSelectedItemId] = useState(''); // Inventory ID
  const [selectedAccountId, setSelectedAccountId] = useState(''); // Expense ID
  const [description, setDescription] = useState('');
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(0);

  const suppliers = contacts.filter(c => c.type === 'SUPPLIER' || c.type === 'BOTH');
  const expenseAccounts = accounts.filter(a => a.type === 'EXPENSE');

  useEffect(() => {
    const loadInventory = async () => {
      const items = await InventoryDB.getAll();
      setInventory(items);
    };
    loadInventory();

    if (warehouses.length > 0) {
        const def = warehouses.find(w => w.isDefault);
        setWarehouseId(def ? def.id : warehouses[0].id);
    }

    if (settings.defaultTaxRate > 0) {
      setTaxRate(settings.defaultTaxRate);
      setIsTaxable(true);
    }
  }, [warehouses, settings.defaultTaxRate]);

  const handleAddItem = () => {
    let newItem: BillItem;

    if (lineType === 'PRODUCT') {
      const invItem = inventory.find(i => i.id === selectedItemId);
      if (!invItem) return;
      newItem = {
        id: newId(),
        type: 'PRODUCT',
        inventoryItemId: invItem.id,
        description: invItem.name,
        quantity: qty,
        unitPrice: price,
        total: qty * price
      };
    } else {
      if (!selectedAccountId || !description) return;
      newItem = {
        id: newId(),
        type: 'EXPENSE',
        expenseAccountId: selectedAccountId,
        description: description,
        quantity: 1,
        unitPrice: price,
        total: price
      };
    }

    setItems([...items, newItem]);
    // Reset inputs
    setQty(1);
    setPrice(0);
    setDescription('');
    setSelectedItemId('');
    setSelectedAccountId('');
  };

  const handleRemoveItem = (id: string) => {
    setItems(items.filter(i => i.id !== id));
  };

  const handleInventorySelect = (id: string) => {
    setSelectedItemId(id);
    const item = inventory.find(i => i.id === id);
    if (item) {
      setPrice(item.averageCost); // Default to last known cost
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId || items.length === 0) return;

    const supplier = contacts.find(c => c.id === supplierId);
    
    const subtotal = items.reduce((sum, i) => sum + i.total, 0);
    const finalTaxRate = isTaxable ? taxRate : 0;
    const taxAmount = subtotal * (finalTaxRate / 100);
    const total = subtotal + taxAmount;

    onSave({
      number: billNumber,
      date,
      dueDate,
      supplierName: supplier?.name || 'Unknown',
      contactId: supplierId,
      warehouseId,
      items,
      subtotal,
      taxRate: finalTaxRate,
      taxAmount,
      total
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Header */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field label={t('purchases.supplier')} required>
          <Select
            value={supplierId || '__none'}
            onValueChange={(value) => setSupplierId(value === '__none' ? '' : value)}
            options={[
              { value: '__none', label: `-- ${t('cmd.footer.select')} --` },
              ...suppliers.map((s) => ({ value: s.id, label: s.name })),
            ]}
            triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
          />
        </Field>
        <Field label={t('purchases.table.number')} required>
          <Input
            type="text"
            required
            value={billNumber}
            onChange={e => setBillNumber(e.target.value)}
            inputClassName="font-mono"
          />
        </Field>
        <Field label={t('common.date')} required>
          <Input
            type="date"
            required
            value={date}
            onChange={e => handleDateChange(e.target.value)}
          />
        </Field>
        <Field label={t('purchases.table.due') || 'Срок оплаты'} required>
          <Input
            type="date"
            required
            value={dueDate}
            onChange={e => setDueDate(e.target.value)}
          />
        </Field>
        <Field label={t('purchases.form.target_warehouse')} required>
          <Select
            value={warehouseId || '__none'}
            onValueChange={(value) => setWarehouseId(value === '__none' ? '' : value)}
            options={[
              { value: '__none', label: t('purchases.form.target_warehouse') },
              ...warehouses.map((w) => ({ value: w.id, label: w.name })),
            ]}
            triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
          />
        </Field>
      </div>

      {/* Tax Config */}
      <div className="flex items-center gap-4 rounded-xl border border-[var(--border-hair)] bg-[var(--bg-sunken)] p-3">
        <label className="flex items-center cursor-pointer">
          <input 
            type="checkbox" 
            checked={isTaxable}
            onChange={(e) => setIsTaxable(e.target.checked)}
            className="rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
          />
          <span className="ml-2 text-sm font-medium text-[var(--text-1)]">{t('purchases.form.input_tax')}</span>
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

      {/* Item Entry */}
      <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-4">
        <div className="flex gap-4 mb-3 text-sm">
          <label className="flex items-center cursor-pointer">
            <input 
              type="radio" 
              name="lineType" 
              value="PRODUCT" 
              checked={lineType === 'PRODUCT'} 
              onChange={() => setLineType('PRODUCT')} 
              className="mr-2"
            />
            {t('purchases.type.product')}
          </label>
          <label className="flex items-center cursor-pointer">
            <input 
              type="radio" 
              name="lineType" 
              value="EXPENSE" 
              checked={lineType === 'EXPENSE'} 
              onChange={() => setLineType('EXPENSE')} 
              className="mr-2"
            />
            {t('purchases.type.expense')}
          </label>
        </div>

        <div className="flex flex-wrap gap-2 items-end">
          {lineType === 'PRODUCT' ? (
            <Field label={t('purchases.type.product')} required className="flex-1 min-w-[200px]">
              <Select
                value={selectedItemId || '__none'}
                onValueChange={(value) => handleInventorySelect(value === '__none' ? '' : value)}
                options={[
                  { value: '__none', label: `${t('cmd.footer.select')}...` },
                  ...inventory.map((item) => ({ value: item.id, label: `${item.name} (${item.sku})` })),
                ]}
                triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
              />
            </Field>
          ) : (
            <div className="flex-1 min-w-[200px] flex gap-2">
              <Field label={t('purchases.form.expense_account')} required className="w-1/2">
                <Select
                  value={selectedAccountId || '__none'}
                  onValueChange={(value) => {
                    const id = value === '__none' ? '' : value;
                    setSelectedAccountId(id);
                    if (id && !description) {
                      const acc = expenseAccounts.find(a => a.id === id);
                      if (acc) setDescription(acc.name);
                    }
                  }}
                  options={[
                    { value: '__none', label: `${t('cmd.footer.select')}...` },
                    ...expenseAccounts.map((acc) => ({ value: acc.id, label: acc.name })),
                  ]}
                  triggerClassName="h-12 w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
                />
              </Field>
              <Field label={t('common.description')} required className="w-1/2">
                <Input
                  type="text"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                />
              </Field>
            </div>
          )}

          <Field label={t('common.quantity')} className="w-20">
            <Input
              type="number"
              min="1"
              value={qty}
              onChange={e => setQty(Number(e.target.value))}
              disabled={lineType === 'EXPENSE'}
              inputClassName="text-center font-mono"
            />
          </Field>
          <Field label={t('common.price')} className="w-28">
            <Input
              type="number"
              min="0"
              value={price}
              onChange={e => setPrice(Number(e.target.value))}
              inputClassName="font-mono"
            />
          </Field>
          <button
            type="button"
            onClick={handleAddItem}
            className="flex h-[48px] items-center justify-center rounded-lg bg-[color:rgba(91,107,255,0.14)] px-4 py-2 text-[var(--iris)] transition-colors hover:bg-[color:rgba(91,107,255,0.2)]"
          >
            <Icon name="plus" className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Items List */}
      <div className="flex-1 max-h-64 overflow-auto rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)]">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-[var(--bg-sunken)] text-xs uppercase text-[var(--text-3)]">
            <tr>
              <th className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('accounting.table.type')}</th>
              <th className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('common.description')}</th>
              <th className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('common.total')}</th>
              <th className="px-4 py-2 w-10"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hair)]">
            {items.map(item => (
              <tr key={item.id}>
                <td className="px-4 py-2 text-xs">
                  <span className={`rounded px-2 py-0.5 ${item.type === 'PRODUCT' ? 'bg-[color:rgba(50,178,130,0.14)] text-[var(--mint)]' : 'bg-[color:rgba(245,158,11,0.14)] text-[var(--amber)]'}`}>
                    {item.type === 'PRODUCT' ? t('purchases.type.product') : t('purchases.type.expense')}
                  </span>
                </td>
                <td className="px-4 py-2 text-[var(--text-1)]">
                  {item.description}
                  {item.type === 'PRODUCT' && <span className="ml-2 text-xs text-[var(--text-3)]">x{item.quantity}</span>}
                </td>
                <td className="px-4 py-2 text-right font-medium text-[var(--text-1)]">{formatCurrency(item.total)}</td>
                <td className="px-4 py-2 text-center">
                  <button onClick={() => handleRemoveItem(item.id)} className="text-[var(--coral)] hover:brightness-110">
                    <Icon name="close" className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Footer Totals */}
      <div className="flex justify-between items-end border-t border-[var(--border-hair)] pt-4">
        <div>
          <button
            type="button"
            onClick={onCancel}
            className="mr-2 rounded-lg border border-[var(--border-hair)] bg-transparent px-4 py-2 text-[var(--text-2)] hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]"
          >
            {t('common.cancel')}
          </button>
        </div>
        <div className="text-right space-y-1">
          <div className="flex justify-between gap-8 text-sm text-[var(--text-2)]">
            <span>{t('pos.subtotal')}:</span>
            <span>{formatCurrency(items.reduce((sum, i) => sum + i.total, 0))}</span>
          </div>
          {isTaxable && (
            <div className="flex justify-between gap-8 text-sm text-[var(--text-2)]">
              <span>{t('pos.tax')} ({taxRate}%):</span>
              <span>{formatCurrency(items.reduce((sum, i) => sum + i.total, 0) * (taxRate / 100))}</span>
            </div>
          )}
          <div className="border-t border-[var(--border-hair)] pt-2 text-2xl font-bold text-[var(--text-1)]">
            {formatCurrency(items.reduce((sum, i) => sum + i.total, 0) * (isTaxable ? (1 + taxRate/100) : 1))}
          </div>
          <button
            type="submit"
            className="mt-2 rounded-lg bg-[var(--iris)] px-6 py-2 font-medium text-white shadow-sm hover:brightness-105"
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </form>
  );
};


