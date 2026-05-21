import React, { useState, useEffect } from 'react';
import { Invoice, InvoiceItem, InventoryItem } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Icon } from '../../../components/Icons';
import { formatCurrency } from '../../../utils/formatters';
import { useAccounting } from '../../../context/AccountingContext';
import { InventoryDB } from '../../../db/helpers';

interface InvoiceFormProps {
  onSave: (invoice: Omit<Invoice, 'id' | 'status'>) => void;
  onCancel: () => void;
}

export const InvoiceForm: React.FC<InvoiceFormProps> = ({ onSave, onCancel }) => {
  const { t } = useLanguage();
  const { settings, warehouses } = useAccounting();
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  
  // Header Info
  const [customerName, setCustomerName] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
  const [invNumber, setInvNumber] = useState(`INV-${Date.now().toString().slice(-6)}`);
  const [warehouseId, setWarehouseId] = useState('');
  
  // Tax
  const [isTaxable, setIsTaxable] = useState(false);
  const [taxRate, setTaxRate] = useState(0);

  // Item Input
  const [selectedItemId, setSelectedItemId] = useState('');
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(0);

  useEffect(() => {
    const loadInventory = async () => {
      const items = await InventoryDB.getAll();
      setInventory(items);
    };
    loadInventory();
    
    // Default tax setting from system settings
    if (settings.defaultTaxRate > 0) {
      setTaxRate(settings.defaultTaxRate);
      setIsTaxable(true);
    }

    if (warehouses.length > 0) {
      const def = warehouses.find(w => w.isDefault);
      setWarehouseId(def ? def.id : warehouses[0].id);
    }
  }, [settings.defaultTaxRate, warehouses]);

  const handleAddItem = () => {
    if (!selectedItemId) return;
    const invItem = inventory.find(i => i.id === selectedItemId);
    if (!invItem) return;

    // Check availability in selected warehouse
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
      total: qty * price
    };

    setItems([...items, newItem]);
    setSelectedItemId('');
    setQty(1);
    setPrice(0);
  };

  const handleRemoveItem = (id: string) => {
    setItems(items.filter(i => i.id !== id));
  };

  const handleInventorySelect = (id: string) => {
    setSelectedItemId(id);
    const item = inventory.find(i => i.id === id);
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

    const subtotal = items.reduce((sum, i) => sum + i.total, 0);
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
      notes: ''
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 h-full flex flex-col">
      {/* Header */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-900 dark:text-gray-400 mb-1">{t('invoices.form.customer')}</label>
          <input
            type="text"
            required
            value={customerName}
            onChange={e => setCustomerName(e.target.value)}
            placeholder="Ex: Customer Name"
            className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-900 dark:text-gray-400 mb-1">{t('invoices.table.number')}</label>
          <input
            type="text"
            required
            value={invNumber}
            onChange={e => setInvNumber(e.target.value)}
            className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 font-mono focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-900 dark:text-gray-400 mb-1">{t('common.date')}</label>
          <input
            type="date"
            required
            value={date}
            onChange={e => setDate(e.target.value)}
            className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-900 dark:text-gray-400 mb-1">{t('invoices.form.warehouse')}</label>
          <select
            value={warehouseId}
            onChange={e => setWarehouseId(e.target.value)}
            className="w-full appearance-none bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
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
          <span className="ml-2 text-sm text-gray-900 dark:text-gray-100 font-medium">{t('invoices.form.tax')}</span>
        </label>
        
        {isTaxable && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600 dark:text-gray-400">{t('accounting.form.rate')}:</span>
            <input 
              type="number"
              min="0"
              max="100"
              value={taxRate}
              onChange={(e) => setTaxRate(Number(e.target.value))}
              className="w-16 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-sm text-center text-gray-900 dark:text-gray-100 outline-none focus:ring-1 focus:ring-blue-500"
            />
            <span className="text-sm text-gray-600 dark:text-gray-400">%</span>
          </div>
        )}
      </div>

      {/* Item Selector */}
      <div className="bg-gray-50 dark:bg-gray-800/50 p-4 rounded-lg border border-gray-300 dark:border-gray-600">
        <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 mb-3">{t('inventory.add')}</h4>
        <div className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs mb-1 text-gray-900 dark:text-gray-300">{t('inventory.stock_card')}</label>
            <select
              value={selectedItemId}
              onChange={e => handleInventorySelect(e.target.value)}
              className="w-full appearance-none bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-blue-500 outline-none"
            >
              <option value="">{t('cmd.footer.select')}...</option>
              {inventory.map(item => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.stockByLocation?.[warehouseId] || 0} {item.unit})
                </option>
              ))}
            </select>
          </div>
          <div className="w-20">
            <label className="block text-xs mb-1 text-gray-900 dark:text-gray-300">{t('common.quantity')}</label>
            <input
              type="number"
              min="1"
              value={qty}
              onChange={e => setQty(Number(e.target.value))}
              className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-blue-500 outline-none"
            />
          </div>
          <div className="w-28">
            <label className="block text-xs mb-1 text-gray-900 dark:text-gray-300">{t('common.price')}</label>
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

      {/* Items Table */}
      <div className="flex-1 overflow-auto border border-gray-300 dark:border-gray-600 rounded-lg">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 dark:bg-gray-800 text-xs uppercase text-gray-500 sticky top-0">
            <tr>
              <th className="px-4 py-2">{t('common.description')}</th>
              <th className="px-4 py-2 text-right">{t('common.quantity')}</th>
              <th className="px-4 py-2 text-right">{t('common.price')}</th>
              <th className="px-4 py-2 text-right">{t('common.total')}</th>
              <th className="px-4 py-2 w-10"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-border dark:divide-dark-border">
            {items.map(item => (
              <tr key={item.id}>
                <td className="px-4 py-2 text-gray-900 dark:text-gray-100">{item.description}</td>
                <td className="px-4 py-2 text-right text-gray-900 dark:text-gray-100">{item.quantity}</td>
                <td className="px-4 py-2 text-right text-gray-900 dark:text-gray-100">{formatCurrency(item.unitPrice)}</td>
                <td className="px-4 py-2 text-right font-medium text-gray-900 dark:text-gray-100">{formatCurrency(item.total)}</td>
                <td className="px-4 py-2 text-center">
                  <button onClick={() => handleRemoveItem(item.id)} className="text-red-500 hover:text-red-700">
                    <Icon name="close" className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-white dark:text-gray-400">{t('common.no_items')}</td>
              </tr>
            )}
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



