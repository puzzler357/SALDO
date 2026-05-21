import React, { useState, useEffect } from 'react';
import { BillOfMaterials, BOMComponent, InventoryItem } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Icon } from '../../../components/Icons';
import { InventoryDB } from '../../../db/helpers';

interface BOMFormProps {
  onSave: (bom: Omit<BillOfMaterials, 'id'>) => void;
  onCancel: () => void;
}

export const BOMForm: React.FC<BOMFormProps> = ({ onSave, onCancel }) => {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [finishedGoodId, setFinishedGoodId] = useState('');
  const [components, setComponents] = useState<BOMComponent[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);

  useEffect(() => {
    const loadInventory = async () => {
      const items = await InventoryDB.getAll();
      setInventory(items);
    };
    loadInventory();
  }, []);

  const addComponent = () => {
    setComponents([...components, { inventoryItemId: '', quantity: 1 }]);
  };

  const updateComponent = (index: number, field: keyof BOMComponent, value: any) => {
    const newComponents = [...components];
    newComponents[index] = { ...newComponents[index], [field]: value };
    setComponents(newComponents);
  };

  const removeComponent = (index: number) => {
    setComponents(components.filter((_, i) => i !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !finishedGoodId || components.length === 0) return;
    
    const validComponents = components.filter(c => c.inventoryItemId && c.quantity > 0);
    if (validComponents.length === 0) return;

    onSave({
      name,
      finishedGoodId,
      components: validComponents
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('mfg.bom.name')} *
        </label>
        <input
          type="text"
          required
          value={name}
          onChange={e => setName(e.target.value)}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          placeholder="Ex: Standard Table"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('mfg.bom.finished_good')} *
        </label>
        <select
          required
          value={finishedGoodId}
          onChange={e => setFinishedGoodId(e.target.value)}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="">-- {t('mfg.bom.select_product')} --</option>
          {inventory.map(item => (
            <option key={item.id} value={item.id}>
              {item.name} ({item.sku})
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec">
          {t('mfg.bom.components')}
        </label>
        {components.map((comp, index) => (
          <div key={index} className="flex gap-2">
            <select
              value={comp.inventoryItemId}
              onChange={e => updateComponent(index, 'inventoryItemId', e.target.value)}
              className="flex-1 bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-2 py-1 text-sm text-light-text dark:text-dark-text"
            >
              <option value="">{t('mfg.bom.select_material')}...</option>
              {inventory.map(item => (
                <option key={item.id} value={item.id} disabled={item.id === finishedGoodId}>
                  {item.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="0.001"
              step="0.001"
              value={comp.quantity}
              onChange={e => updateComponent(index, 'quantity', Number(e.target.value))}
              className="w-24 bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-2 py-1 text-sm text-light-text dark:text-dark-text text-right"
              placeholder={t('common.quantity')}
            />
            <button
              type="button"
              onClick={() => removeComponent(index)}
              className="p-1 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/30 rounded"
            >
              <Icon name="close" className="w-4 h-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={addComponent}
          className="text-sm text-primary hover:underline flex items-center"
        >
          <Icon name="plus" className="w-4 h-4 mr-1" /> {t('mfg.bom.add_component')}
        </button>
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