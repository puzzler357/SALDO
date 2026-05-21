import React, { useState, useEffect } from 'react';
import { PurchaseOrder, BillItem, Contact, InventoryItem } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Icon } from '../../../components/Icons';
import { formatCurrency } from '../../../utils/formatters';
import { useAccounting } from '../../../context/AccountingContext';
import { InventoryDB } from '../../../db/helpers';

interface PurchaseOrderFormProps {
  onSave: (po: Omit<PurchaseOrder, 'id'>) => void;
  onCancel: () => void;
  contacts: Contact[];
}

export const PurchaseOrderForm: React.FC<PurchaseOrderFormProps> = ({ onSave, onCancel, contacts }) => {
  const { t } = useLanguage();
  const { warehouses } = useAccounting();
  const [items, setItems] = useState<BillItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  
  // Header
  const [supplierId, setSupplierId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [expectedDate, setExpectedDate] = useState(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
  const [poNumber, setPoNumber] = useState(`PO-${Date.now().toString().slice(-6)}`);
  const [warehouseId, setWarehouseId] = useState('');

  // Item Input
  const [selectedItemId, setSelectedItemId] = useState(''); 
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(0);

  const suppliers = contacts.filter(c => c.type === 'SUPPLIER' || c.type === 'BOTH');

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
  }, [warehouses]);

  const handleAddItem = () => {
    const invItem = inventory.find(i => i.id === selectedItemId);
    if (!invItem) return;
    
    const newItem: BillItem = {
        id: Date.now().toString(),
        type: 'PRODUCT',
        inventoryItemId: invItem.id,
        description: invItem.name,
        quantity: qty,
        unitPrice: price,
        total: qty * price
    };

    setItems([...items, newItem]);
    // Reset inputs
    setQty(1);
    setPrice(0);
    setSelectedItemId('');
  };

  const handleRemoveItem = (id: string) => {
    setItems(items.filter(i => i.id !== id));
  };

  const handleInventorySelect = (id: string) => {
    setSelectedItemId(id);
    const item = inventory.find(i => i.id === id);
    if (item) {
      setPrice(item.averageCost);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId || items.length === 0) return;

    const supplier = contacts.find(c => c.id === supplierId);
    const total = items.reduce((sum, i) => sum + i.total, 0);

    onSave({
      number: poNumber,
      date,
      expectedDate,
      supplierName: supplier?.name || t('common.unknown'),
      contactId: supplierId,
      warehouseId,
      items,
      subtotal: total,
      taxAmount: 0,
      taxRate: 0,
      total,
      status: 'SENT'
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
            <option value="">{t('purchases.form.select_supplier')}</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            {t('purchases.form.po_number')}
          </label>
          <input
            type="text"
            required
            value={poNumber}
            onChange={e => setPoNumber(e.target.value)}
            className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 font-mono outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 mb-1">
            {t('purchases.form.order_date')}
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
            {t('purchases.form.expected_delivery')}
          </label>
          <input
            type="date"
            required
            value={expectedDate}
            onChange={e => setExpectedDate(e.target.value)}
            className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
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

      {/* Item Entry */}
      <div className="bg-gray-50 dark:bg-gray-800/50 p-4 rounded-lg border border-gray-300 dark:border-gray-600">
        <div className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs mb-1 text-gray-500">{t('purchases.type.product')}</label>
              <select
                value={selectedItemId}
                onChange={e => handleInventorySelect(e.target.value)}
                className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-blue-500 outline-none"
              >
                <option value="">{t('purchases.form.select_item')}</option>
                {inventory.map(item => (
                  <option key={item.id} value={item.id}>{item.name} ({item.sku})</option>
                ))}
              </select>
            </div>

          <div className="w-20">
            <label className="block text-xs mb-1 text-gray-500">{t('common.quantity')}</label>
            <input
              type="number"
              min="1"
              value={qty}
              onChange={e => setQty(Number(e.target.value))}
              className="w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-blue-500 outline-none"
            />
          </div>
          <div className="w-28">
            <label className="block text-xs mb-1 text-gray-500">{t('purchases.form.unit_price')}</label>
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
          </tbody>
        </table>
      </div>

      {/* Footer */}
      <div className="flex justify-between items-end border-t border-gray-300 dark:border-gray-600 pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800 rounded-lg"
        >
          {t('common.cancel')}
        </button>
        <div className="text-right">
          <div className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-2">
            {t('common.total')}: {formatCurrency(items.reduce((sum, i) => sum + i.total, 0))}
          </div>
          <button
            type="submit"
            className="px-6 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 shadow-sm font-medium"
          >
            {t('purchases.form.submit_order')}
          </button>
        </div>
      </div>
    </form>
  );
};


