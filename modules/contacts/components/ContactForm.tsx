import React, { useState } from 'react';
import { Contact, ContactType } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Select } from '../../../components/primitives';

interface ContactFormProps {
  onSave: (data: Omit<Contact, 'id'>) => void;
  onCancel: () => void;
}

export const ContactForm: React.FC<ContactFormProps> = ({ onSave, onCancel }) => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    name: '',
    type: 'CUSTOMER' as ContactType,
    phone: '',
    email: '',
    taxId: '',
    address: '',
    notes: ''
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('contacts.table.name')} *
        </label>
        <input
          type="text"
          required
          value={formData.name}
          onChange={e => setFormData({...formData, name: e.target.value})}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('contacts.table.type')}
          </label>
          <Select
            value={formData.type}
            onValueChange={(value) => setFormData({ ...formData, type: value as ContactType })}
            options={[
              { value: 'CUSTOMER', label: t('contacts.type.customer') },
              { value: 'SUPPLIER', label: t('contacts.type.supplier') },
              { value: 'BOTH', label: t('contacts.type.both') },
            ]}
            triggerClassName="w-full bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-light-text dark:text-dark-text"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            Tax ID / ИНН
          </label>
          <input
            type="text"
            value={formData.taxId}
            onChange={e => setFormData({...formData, taxId: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            Phone
          </label>
          <input
            type="text"
            value={formData.phone}
            onChange={e => setFormData({...formData, phone: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            Email
          </label>
          <input
            type="email"
            value={formData.email}
            onChange={e => setFormData({...formData, email: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          Address
        </label>
        <input
          type="text"
          value={formData.address}
          onChange={e => setFormData({...formData, address: e.target.value})}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        />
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