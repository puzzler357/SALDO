import React, { useState, useEffect } from 'react';
import { Bill, BillItem, BillItemType, Contact, InventoryItem, Account } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Icon } from '../../../components/Icons';
import { formatCurrency } from '../../../utils/formatters';
import { useAccounting } from '../../../context/AccountingContext';
import { InventoryDB } from '../../../db/helpers';

interface BillFormProps {
  onSave: (bill: Omit<Bill, 'id' | 'status'>) => void;
  onCancel: () => void;
  contacts: Contact[];
  accounts: Account[]; // To pick expense accounts
}

export const BillForm: React.FC<BillFormProps> = ({ onSave, onCancel, contacts, accounts }) => {
  const { t } = useLanguage();
  const { warehouses, settings } = useAccounting();
  const [items, setItems] = useState<BillItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  
  // Header
  const [supplierId, setSupplierId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
  const [billNumber, setBillNumber] = useState(`BILL-${Date.now().toString().slice(-6)}`);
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
        id: Date.now().toString(),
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
        id: Date.now().toString(),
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
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            {t('purchases.supplier')}
          </label>
          <select
            required
            value={supplierId}
            onChange={e => setSupplierId(e.target.value)}
            className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">-- {t('cmd.footer.select')} --</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            {t('purchases.table.number')}
          </label>
          <input
            type="text"
            required
            value={billNumber}
            onChange={e => setBillNumber(e.target.value)}
            className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 font-mono outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            {t('common.date')}
          </label>
          <input
            type="date"
            required
            value={date}
            onChange={e => setDate(e.target.value)}
            className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            {t('purchases.form.target_warehouse')}
          </label>
          <select
            value={warehouseId}
            onChange={e => setWarehouseId(e.target.value)}
            className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
          >
            {warehouses.map(w => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Tax Config */}
      <div className="flex items-center gap-4 bg-gray-50 dark:bg-gray-800/50 p-3 rounded-lg border border-gray-300 dark:border-gray-600">
        <label className="flex items-center cursor-pointer">
          <input 
            type="checkbox" 
            checked={isTaxable}
            onChange={(e) => setIsTaxable(e.target.checked)}
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          <span className="ml-2 text-sm text-gray-900 dark:text-gray-100 font-medium">{t('purchases.form.input_tax')}</span>
        </label>
        
        {isTaxable && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500 dark:text-gray-400">{t('accounting.form.rate')}:</span>
            <input 
              type="number"
              min="0"
              max="100"
              value={taxRate}
              onChange={(e) => setTaxRate(Number(e.target.value))}
              className="w-16 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-sm text-center outline-none focus:ring-1 focus:ring-blue-500"
            />
            <span className="text-sm text-gray-500 dark:text-gray-400">%</span>
          </div>
        )}
      </div>

      {/* Item Entry */}
      <div className="bg-gray-50 dark:bg-gray-800/50 p-4 rounded-lg border border-gray-300 dark:border-gray-600">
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
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs mb-1 text-gray-500">{t('purchases.type.product')}</label>
              <select
                value={selectedItemId}
                onChange={e => handleInventorySelect(e.target.value)}
                className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-blue-500 outline-none"
              >
                <option value="">{t('cmd.footer.select')}...</option>
                {inventory.map(item => (
                  <option key={item.id} value={item.id}>{item.name} ({item.sku})</option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex-1 min-w-[200px] flex gap-2">
              <div className="w-1/2">
                <label className="block text-xs mb-1 text-gray-500">{t('purchases.form.expense_account')}</label>
                <select
                  value={selectedAccountId}
                  onChange={e => setSelectedAccountId(e.target.value)}
                  className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-blue-500 outline-none"
                >
                  <option value="">{t('cmd.footer.select')}...</option>
                  {expenseAccounts.map(acc => (
                    <option key={acc.id} value={acc.id}>{acc.name}</option>
                  ))}
                </select>
              </div>
              <div className="w-1/2">
                <label className="block text-xs mb-1 text-gray-500">{t('common.description')}</label>
                <input
                  type="text"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-blue-500 outline-none"
                />
              </div>
            </div>
          )}

          <div className="w-20">
            <label className="block text-xs mb-1 text-gray-500">{t('common.quantity')}</label>
            <input
              type="number"
              min="1"
              value={qty}
              onChange={e => setQty(Number(e.target.value))}
              disabled={lineType === 'EXPENSE'}
              className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-blue-500 outline-none disabled:opacity-50"
            />
          </div>
          <div className="w-28">
            <label className="block text-xs mb-1 text-gray-500">{t('common.price')}</label>
            <input
              type="number"
              min="0"
              value={price}
              onChange={e => setPrice(Number(e.target.value))}
              className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-blue-500 outline-none"
            />
          </div>
          <button
            type="button"
            onClick={handleAddItem}
            className="px-4 py-2 bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 rounded-lg hover:bg-blue-200 transition-colors h-[38px] flex items-center justify-center"
          >
            <Icon name="plus" className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Items List */}
      <div className="flex-1 overflow-auto border border-gray-300 dark:border-gray-600 rounded-lg max-h-64">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 dark:bg-gray-800 text-xs uppercase text-gray-500 sticky top-0">
            <tr>
              <th className="px-4 py-2">{t('accounting.table.type')}</th>
              <th className="px-4 py-2">{t('common.description')}</th>
              <th className="px-4 py-2 text-right">{t('common.total')}</th>
              <th className="px-4 py-2 w-10"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-border dark:divide-dark-border">
            {items.map(item => (
              <tr key={item.id}>
                <td className="px-4 py-2 text-xs">
                  <span className={`px-2 py-0.5 rounded ${item.type === 'PRODUCT' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                    {item.type === 'PRODUCT' ? t('purchases.type.product') : t('purchases.type.expense')}
                  </span>
                </td>
                <td className="px-4 py-2 text-gray-900 dark:text-gray-100">
                  {item.description}
                  {item.type === 'PRODUCT' && <span className="text-gray-500 text-xs ml-2">x{item.quantity}</span>}
                </td>
                <td className="px-4 py-2 text-right font-medium text-gray-900 dark:text-gray-100">{formatCurrency(item.total)}</td>
                <td className="px-4 py-2 text-center">
                  <button onClick={() => handleRemoveItem(item.id)} className="text-red-500 hover:text-red-700">
                    <Icon name="close" className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Footer Totals */}
      <div className="flex justify-between items-end border-t border-gray-300 dark:border-gray-600 pt-4">
        <div>
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800 rounded-lg mr-2"
          >
            {t('common.cancel')}
          </button>
        </div>
        <div className="text-right space-y-1">
          <div className="text-sm text-gray-500 flex justify-between gap-8">
            <span>{t('pos.subtotal')}:</span>
            <span>{formatCurrency(items.reduce((sum, i) => sum + i.total, 0))}</span>
          </div>
          {isTaxable && (
            <div className="text-sm text-gray-500 flex justify-between gap-8">
              <span>{t('pos.tax')} ({taxRate}%):</span>
              <span>{formatCurrency(items.reduce((sum, i) => sum + i.total, 0) * (taxRate / 100))}</span>
            </div>
          )}
          <div className="text-2xl font-bold text-gray-900 dark:text-gray-100 pt-2 border-t border-gray-300 dark:border-gray-600">
            {formatCurrency(items.reduce((sum, i) => sum + i.total, 0) * (isTaxable ? (1 + taxRate/100) : 1))}
          </div>
          <button
            type="submit"
            className="mt-2 px-6 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 shadow-sm font-medium"
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </form>
  );
};


