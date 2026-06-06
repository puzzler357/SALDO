import React, { useState } from 'react';
import { BillOfMaterials, WorkOrder } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Select } from '../../../components/primitives';

interface WorkOrderFormProps {
  boms: BillOfMaterials[];
  onSave: (data: Omit<WorkOrder, 'id'>) => void;
  onCancel: () => void;
}

export const WorkOrderForm: React.FC<WorkOrderFormProps> = ({ boms, onSave, onCancel }) => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    number: `WO-${Date.now().toString().slice(-6)}`,
    bomId: '',
    quantity: 1,
    startDate: new Date().toISOString().split('T')[0],
    dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // +3 days
    notes: ''
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.bomId) return;
    
    const selectedBom = boms.find(b => b.id === formData.bomId);
    if (!selectedBom) return;

    onSave({
      ...formData,
      bomName: selectedBom.name,
      status: 'PLANNED'
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('mfg.form.order_number')}
        </label>
        <input
          type="text"
          required
          value={formData.number}
          onChange={e => setFormData({ ...formData, number: e.target.value })}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text font-mono outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('mfg.form.select_bom')} *
        </label>
        <Select
          value={formData.bomId || '__none'}
          onValueChange={(value) => setFormData({ ...formData, bomId: value === '__none' ? '' : value })}
          options={[
            { value: '__none', label: `-- ${t('cmd.footer.select')} --` },
            ...boms.map((b) => ({ value: b.id, label: b.name })),
          ]}
          triggerClassName="w-full bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-light-text dark:text-dark-text"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('common.quantity')}
          </label>
          <input
            type="number"
            min="1"
            required
            value={formData.quantity}
            onChange={e => setFormData({ ...formData, quantity: Number(e.target.value) })}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('mfg.form.planned_date')}
          </label>
          <input
            type="date"
            required
            value={formData.dueDate}
            onChange={e => setFormData({ ...formData, dueDate: e.target.value })}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('common.notes')}
        </label>
        <textarea
          rows={3}
          value={formData.notes}
          onChange={e => setFormData({ ...formData, notes: e.target.value })}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      <div className="flex justify-end space-x-3 pt-4 border-t border-light-border dark:border-dark-border mt-2">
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
          {t('mfg.form.create_btn')}
        </button>
      </div>
    </form>
  );
};