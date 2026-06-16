import React, { useState } from 'react';
import { Contact, ContactType } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Select } from '../../../components/primitives';

interface ContactFormProps {
  onSave: (data: Omit<Contact, 'id'>) => void;
  onCancel: () => void;
  initialData?: Contact;
}

const inputCls = "w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]";
const labelCls = "block text-sm font-medium text-[var(--text-2)] mb-1";
const sectionCls = "text-[10px] font-bold uppercase tracking-widest text-[var(--text-3)] mb-3 mt-5 border-b border-[var(--border-hair)] pb-1";

export const ContactForm: React.FC<ContactFormProps> = ({ onSave, onCancel, initialData }) => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    name: initialData?.name ?? '',
    type: (initialData?.type ?? 'CUSTOMER') as ContactType,
    phone: initialData?.phone ?? '',
    email: initialData?.email ?? '',
    taxId: initialData?.taxId ?? '',
    address: initialData?.address ?? '',
    legalAddress: initialData?.legalAddress ?? '',
    physicalAddress: initialData?.physicalAddress ?? '',
    bankName: initialData?.bankName ?? '',
    bankAddress: initialData?.bankAddress ?? '',
    bankCode: initialData?.bankCode ?? '',
    swift: initialData?.swift ?? '',
    accountNumber: initialData?.accountNumber ?? '',
    currencyAccountNumber: initialData?.currencyAccountNumber ?? '',
    correspondentAccount: initialData?.correspondentAccount ?? '',
    notes: initialData?.notes ?? ''
  });

  const set = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setFormData({ ...formData, [field]: e.target.value });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
  };

  const handleArrowNav = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const active = document.activeElement as HTMLElement;
    if (active.tagName !== 'INPUT') return;
    const inputs = Array.from(
      e.currentTarget.querySelectorAll<HTMLInputElement>('input:not([disabled]):not([type="hidden"])')
    );
    const idx = inputs.indexOf(active as HTMLInputElement);
    if (idx === -1) return;
    e.preventDefault();
    const next = e.key === 'ArrowDown' ? inputs[idx + 1] : inputs[idx - 1];
    next?.focus();
  };

  return (
    <form onSubmit={handleSubmit} onKeyDown={handleArrowNav} className="space-y-4">

      {/* Общая информация */}
      <div>
        <label className={labelCls}>{t('contacts.table.name')} *</label>
        <input type="text" required value={formData.name} onChange={set('name')} className={inputCls} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>{t('contacts.table.type')}</label>
          <Select
            value={formData.type}
            onValueChange={(value) => setFormData({ ...formData, type: value as ContactType })}
            options={[
              { value: 'CUSTOMER', label: t('contacts.type.customer') },
              { value: 'SUPPLIER', label: t('contacts.type.supplier') },
              { value: 'BOTH', label: t('contacts.type.both') },
            ]}
            triggerClassName="w-full bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
          />
        </div>
        <div>
          <label className={labelCls}>Tax ID / ИНН</label>
          <input type="text" value={formData.taxId} onChange={set('taxId')} className={inputCls} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>{t('settings.company.phone')}</label>
          <input type="tel" value={formData.phone} onChange={set('phone')} placeholder="+993 12 45-67-89" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Email</label>
          <input type="email" value={formData.email} onChange={set('email')} className={inputCls} />
        </div>
      </div>

      {/* Адреса */}
      <div className={sectionCls}>{t('settings.company.section.address')}</div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>{t('settings.company.legal_address')}</label>
          <input type="text" value={formData.legalAddress} onChange={set('legalAddress')} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>{t('settings.company.physical_address')}</label>
          <input type="text" value={formData.physicalAddress} onChange={set('physicalAddress')} className={inputCls} />
        </div>
      </div>

      {/* Банковские реквизиты */}
      <div className={sectionCls}>{t('settings.company.section.bank')}</div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>{t('settings.company.bank')}</label>
          <input type="text" value={formData.bankName} onChange={set('bankName')} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>{t('settings.company.bank_address')}</label>
          <input type="text" value={formData.bankAddress} onChange={set('bankAddress')} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>{t('settings.company.bank_code')}</label>
          <input type="text" value={formData.bankCode} onChange={set('bankCode')} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>{t('settings.company.swift')}</label>
          <input type="text" value={formData.swift} onChange={set('swift')} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>{t('settings.company.account')}</label>
          <input type="text" value={formData.accountNumber} onChange={set('accountNumber')} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>{t('settings.company.currency_account')}</label>
          <input type="text" value={formData.currencyAccountNumber} onChange={set('currencyAccountNumber')} className={inputCls} />
        </div>
        <div className="md:col-span-2">
          <label className={labelCls}>{t('settings.company.correspondent_account')}</label>
          <input type="text" value={formData.correspondentAccount} onChange={set('correspondentAccount')} className={inputCls} />
        </div>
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
