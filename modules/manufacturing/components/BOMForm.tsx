import React, { useState, useEffect } from 'react';
import { BillOfMaterials, BOMComponent, InventoryItem } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Icon } from '../../../components/Icons';
import { InventoryDB } from '../../../db/helpers';
import { Select } from '../../../components/primitives';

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
        <Select
          value={finishedGoodId || '__none'}
          onValueChange={(value) => setFinishedGoodId(value === '__none' ? '' : value)}
          options={[
            { value: '__none', label: `-- ${t('mfg.bom.select_product')} --` },
            ...inventory.map((item) => ({ value: item.id, label: `${item.name} (${item.sku})` })),
          ]}
          triggerClassName="w-full bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-light-text dark:text-dark-text"
        />
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec">
          {t('mfg.bom.components')}
        </label>
        {components.map((comp, index) => (
          <div key={index} className="flex gap-2">
            <Select
              value={comp.inventoryItemId || '__none'}
              onValueChange={(value) => updateComponent(index, 'inventoryItemId', value === '__none' ? '' : value)}
              options={[
                { value: '__none', label: `${t('mfg.bom.select_material')}...` },
                ...inventory
                  .filter((item) => item.id !== finishedGoodId)
                  .map((item) => ({ value: item.id, label: item.name })),
              ]}
              triggerClassName="flex-1 bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-sm text-light-text dark:text-dark-text"
            />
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
              className="p-1 text-[var(--coral)] hover:bg-[color:var(--coral)]/15 dark:hover:bg-[color:var(--coral)]/30 rounded"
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
          className="px-4 py-2 rounded-lg text-sm font-medium text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-light-bg dark:hover:bg-dark-bg transition-colors"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg text-sm font-medium bg-primary text-white hover:bg-[color:var(--iris)]/85 transition-colors shadow-sm"
        >
          {t('common.save')}
        </button>
      </div>
    </form>
  );
};