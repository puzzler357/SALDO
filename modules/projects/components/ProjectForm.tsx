import React, { useState } from 'react';
import { Project, ProjectStatus } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Select } from '../../../components/primitives';
import { todayISO } from '../../../utils/dates';

interface ProjectFormProps {
  onSave: (data: Omit<Project, 'id'>) => void;
  onCancel: () => void;
  initialData?: Project;
}

export const ProjectForm: React.FC<ProjectFormProps> = ({ onSave, onCancel, initialData }) => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    code: initialData?.code || '',
    name: initialData?.name || '',
    status: (initialData?.status || 'ACTIVE') as ProjectStatus,
    budget: initialData?.budget?.toString() || '',
    description: initialData?.description || '',
    startDate: initialData?.startDate || todayISO(),
    endDate: initialData?.endDate || ''
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...formData,
      budget: Number(formData.budget) || 0
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('accounting.table.code')} *
          </label>
          <input
            type="text"
            required
            value={formData.code}
            onChange={e => setFormData({...formData, code: e.target.value})}
            className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)] font-mono"
            placeholder="PRJ-001"
          />
        </div>
        <div className="col-span-2">
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('projects.form.name')} *
          </label>
          <input
            type="text"
            required
            value={formData.name}
            onChange={e => setFormData({...formData, name: e.target.value})}
            className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('common.status')}
          </label>
          <Select
            value={formData.status}
            onValueChange={value => setFormData({ ...formData, status: value as ProjectStatus })}
            options={[
              { value: 'ACTIVE', label: t('projects.status.active') },
              { value: 'ARCHIVED', label: t('projects.status.archived') },
              { value: 'COMPLETED', label: t('projects.status.completed') },
            ]}
            triggerClassName="w-full bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('projects.budget')} (TMT)
          </label>
          <input
            type="number"
            min="0"
            value={formData.budget}
            onChange={e => setFormData({...formData, budget: e.target.value})}
            className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)] font-mono"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('projects.form.start_date')}
          </label>
          <input
            type="date"
            value={formData.startDate}
            onChange={e => setFormData({...formData, startDate: e.target.value})}
            className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('projects.form.end_date')}
          </label>
          <input
            type="date"
            value={formData.endDate}
            onChange={e => setFormData({...formData, endDate: e.target.value})}
            className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
          {t('common.description')}
        </label>
        <textarea
          rows={3}
          value={formData.description}
          onChange={e => setFormData({...formData, description: e.target.value})}
          className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
        />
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