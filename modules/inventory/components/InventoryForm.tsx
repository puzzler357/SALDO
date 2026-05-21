import React, { useState } from 'react';
import { InventoryItem } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';

interface InventoryFormProps {
  onSave: (data: Omit<InventoryItem, 'id'>) => void;
  onCancel: () => void;
}

export const InventoryForm: React.FC<InventoryFormProps> = ({ onSave, onCancel }) => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    sku: '',
    name: '',
    unit: 'шт',
    salesPrice: '',
    category: ''
  });

  const categories = ['Электроника', 'Мебель', 'Офисные принадлежности', 'Сырье', 'Готовая продукция', 'Услуги'];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      sku: formData.sku,
      name: formData.name,
      unit: formData.unit,
      quantity: 0, // Initial quantity is 0, must use "Purchase" to add stock
      averageCost: 0,
      salesPrice: Number(formData.salesPrice) || 0,
      category: formData.category || 'Без категории'
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('inventory.table.sku')}
          </label>
          <input
            type="text"
            required
            value={formData.sku}
            onChange={e => setFormData({...formData, sku: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary font-mono"
            placeholder="ITEM-001"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('inventory.form.unit')}
          </label>
          <select
            value={formData.unit}
            onChange={e => setFormData({...formData, unit: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="шт">Шт (Pcs)</option>
            <option value="кг">Кг (Kg)</option>
            <option value="м">Метр (m)</option>
            <option value="м²">М² (m²)</option>
            <option value="м³">М³ (m³)</option>
            <option value="л">Литр (L)</option>
            <option value="кор">Коробка (Box)</option>
            <option value="компл">Комплект (Set)</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('inventory.table.name')}
        </label>
        <input
          type="text"
          required
          value={formData.name}
          onChange={e => setFormData({...formData, name: e.target.value})}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          placeholder="Ex: MacBook Pro 14"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('inventory.form.category')}
          </label>
          <input
            type="text"
            list="categories"
            value={formData.category}
            onChange={e => setFormData({...formData, category: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
            placeholder="..."
          />
          <datalist id="categories">
            {categories.map(c => <option key={c} value={c} />)}
          </datalist>
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('inventory.table.price')}
          </label>
          <input
            type="number"
            min="0"
            value={formData.salesPrice}
            onChange={e => setFormData({...formData, salesPrice: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary font-mono"
          />
        </div>
      </div>

      <div className="flex justify-end space-x-3 pt-4 border-t border-light-border dark:border-dark-border mt-6">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm font-medium text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg text-sm font-medium bg-primary-500 text-white hover:bg-primary-600 transition-colors shadow-sm"
        >
          {t('common.save')}
        </button>
      </div>
    </form>
  );
};