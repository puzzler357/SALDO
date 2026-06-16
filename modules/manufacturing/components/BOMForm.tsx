import React, { useState, useEffect } from 'react';
import { BillOfMaterials, BOMComponent, InventoryItem } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Icon } from '../../../components/Icons';
import { InventoryDB } from '../../../db/helpers';
import { Select } from '../../../components/primitives';

const QtyInput: React.FC<{ value: number; onChange: (v: number) => void }> = ({ value, onChange }) => {
  const [text, setText] = useState(() => String(value).replace('.', ','));

  useEffect(() => {
    setText(String(value).replace('.', ','));
  }, [value]);

  const decrement = () => onChange(Math.max(0.001, Math.round((value - 1) * 1000) / 1000));
  const increment = () => onChange(Math.round((value + 1) * 1000) / 1000);

  return (
    <div className="flex items-center border border-[var(--border-hair)] rounded-lg overflow-hidden bg-[var(--bg-sunken)] shrink-0">
      <button
        type="button"
        onClick={decrement}
        className="px-2.5 py-2 text-[var(--text-2)] hover:text-[var(--text-1)] hover:bg-[var(--bg-surface)] transition-colors text-base leading-none select-none"
      >
        −
      </button>
      <input
        type="text"
        inputMode="decimal"
        value={text}
        onChange={e => {
          setText(e.target.value);
          const num = parseFloat(e.target.value.replace(',', '.'));
          if (!isNaN(num) && num > 0) onChange(num);
        }}
        onBlur={() => setText(String(value).replace('.', ','))}
        onFocus={e => e.target.select()}
        className="w-14 bg-transparent px-1 py-2 text-sm text-[var(--text-1)] text-center outline-none"
      />
      <button
        type="button"
        onClick={increment}
        className="px-2.5 py-2 text-[var(--text-2)] hover:text-[var(--text-1)] hover:bg-[var(--bg-surface)] transition-colors text-base leading-none select-none"
      >
        +
      </button>
    </div>
  );
};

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
        <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
          {t('mfg.bom.name')} *
        </label>
        <input
          type="text"
          required
          value={name}
          onChange={e => setName(e.target.value)}
          className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
          placeholder="Ex: Standard Table"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
          {t('mfg.bom.finished_good')} *
        </label>
        <Select
          value={finishedGoodId || '__none'}
          onValueChange={(value) => setFinishedGoodId(value === '__none' ? '' : value)}
          options={[
            { value: '__none', label: `-- ${t('mfg.bom.select_product')} --` },
            ...inventory.map((item) => ({ value: item.id, label: `${item.name} (${item.sku})` })),
          ]}
          triggerClassName="w-full bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
        />
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium text-[var(--text-2)]">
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
              triggerClassName="flex-1 bg-[var(--bg-sunken)] border-[var(--border-hair)] text-sm text-[var(--text-1)]"
            />
            <QtyInput
              value={comp.quantity}
              onChange={v => updateComponent(index, 'quantity', v)}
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
          className="text-sm text-[var(--iris)] hover:underline flex items-center"
        >
          <Icon name="plus" className="w-4 h-4 mr-1" /> {t('mfg.bom.add_component')}
        </button>
      </div>

      <div className="flex justify-end space-x-3 pt-4 border-t border-[var(--border-hair)] mt-6">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm font-medium text-[var(--text-2)] hover:text-[var(--text-1)] hover:bg-[var(--bg-sunken)] transition-colors"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg text-sm font-medium bg-[var(--iris)] text-white hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors shadow-sm"
        >
          {t('common.save')}
        </button>
      </div>
    </form>
  );
};