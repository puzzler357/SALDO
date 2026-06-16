import React, { useState, useMemo } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Contact } from '../../types';
import { Icon } from '../../components/Icons';
import { Sheet } from '../../components/Sheet';
import { ContactForm } from './components/ContactForm';
import { ContactStatement } from './components/ContactStatement';
import { useNotification } from '../../context/NotificationContext';
import { BulkSelectionToolbar } from '../../components/BulkSelectionToolbar';
import { useSelectableIds } from '../../hooks/useSelectableIds';
import { Dialog } from '../../components/primitives/Dialog';

type TypeFilter = 'ALL' | 'CUSTOMER' | 'SUPPLIER' | 'BOTH';

export const Contacts: React.FC = () => {
  const { contacts, addContact, updateContact, deleteContact, transactions, invoices, bills } = useAccounting();
  const { t } = useLanguage();
  const { notify } = useNotification();

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{ open: boolean; message: string; action: (() => void) | null }>({ open: false, message: '', action: null });
  const openConfirm = (message: string, action: () => void) => setConfirmDialog({ open: true, message, action });
  const handleConfirm = () => { confirmDialog.action?.(); setConfirmDialog({ open: false, message: '', action: null }); };

  const {
    selectedIds: selectedContactIds,
    selectedCount,
    clearSelection,
    toggleSelection,
    removeSelection,
    isSelected,
    areAllSelected,
    selectAll,
  } = useSelectableIds();

  const filteredContacts = useMemo(() => {
    return contacts.filter(c => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        c.name.toLowerCase().includes(q) ||
        c.phone?.includes(searchQuery) ||
        c.email?.toLowerCase().includes(q);
      const matchesType = typeFilter === 'ALL' || c.type === typeFilter;
      return matchesSearch && matchesType;
    });
  }, [contacts, searchQuery, typeFilter]);

  const handleUpdateContact = (data: Omit<Contact, 'id'>) => {
    if (!editingContact) return;
    updateContact(editingContact.id, data);
    const updated: Contact = { ...editingContact, ...data };
    if (selectedContact?.id === editingContact.id) setSelectedContact(updated);
    setEditingContact(null);
    notify('Данные контрагента обновлены', 'success');
  };

  const handleSaveContact = (data: Omit<Contact, 'id'>) => {
    const nameLower = data.name.trim().toLowerCase();
    const duplicate = contacts.find(c => c.name.trim().toLowerCase() === nameLower);
    if (duplicate) {
      notify(`Контрагент «${duplicate.name}» уже существует`, 'warning');
      return;
    }
    addContact(data);
    setIsModalOpen(false);
    notify('Contact added successfully', 'success');
  };

  const handleDelete = (id: string) => {
    openConfirm(t('common.delete_confirm'), () => {
      deleteContact(id);
      removeSelection(id);
      if (selectedContact?.id === id) setSelectedContact(null);
      notify('Contact deleted', 'success');
    });
  };

  const handleBulkDelete = () => {
    if (selectedContactIds.length === 0) return;
    openConfirm(t('common.delete_confirm'), () => {
      selectedContactIds.forEach((id) => deleteContact(id));
      clearSelection();
      notify('Contacts deleted', 'success');
    });
  };

  const getTypeStyle = (type: string) => {
    switch (type) {
      case 'CUSTOMER': return 'bg-[color:rgba(91,107,255,0.14)] text-[var(--iris)]';
      case 'SUPPLIER': return 'bg-[color:rgba(255,159,67,0.14)] text-[var(--amber)]';
      default:         return 'bg-[color:rgba(91,107,255,0.14)] text-[var(--iris)]';
    }
  };

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'CUSTOMER': return t('contacts.type.customer') || 'Клиент';
      case 'SUPPLIER': return t('contacts.type.supplier') || 'Поставщик';
      case 'BOTH':     return t('contacts.type.both') || 'Оба';
      default:         return type;
    }
  };

  const typeTabs: { key: TypeFilter; label: string }[] = [
    { key: 'ALL',      label: t('common.all') },
    { key: 'CUSTOMER', label: t('contacts.type.customer') || 'Клиенты' },
    { key: 'SUPPLIER', label: t('contacts.type.supplier') || 'Поставщики' },
    { key: 'BOTH',     label: t('contacts.type.both') || 'Оба' },
  ];

  const typeCounts: Record<TypeFilter, number> = {
    ALL:      contacts.length,
    CUSTOMER: contacts.filter(c => c.type === 'CUSTOMER').length,
    SUPPLIER: contacts.filter(c => c.type === 'SUPPLIER').length,
    BOTH:     contacts.filter(c => c.type === 'BOTH').length,
  };

  return (
    <>
      <div className="p-4 md:p-6 space-y-6">
        {/* Заголовок */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[var(--text-1)]">{t('contacts.title')}</h1>
            <p className="mt-1 text-sm text-[var(--text-2)]">
              {t('contacts.subtitle') || 'Клиенты, поставщики и деловые партнёры'}
            </p>
          </div>
          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[var(--iris)] hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors shadow-sm shrink-0"
          >
            <Icon name="plus" className="w-4 h-4" />
            <span className="hidden sm:inline">{t('contacts.add')}</span>
          </button>
        </div>

        {/* Фильтры + поиск */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex border-b border-[var(--border-hair)]">
            {typeTabs.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setTypeFilter(key)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
                  typeFilter === key
                    ? 'border-[var(--iris)] text-[var(--iris)]'
                    : 'border-transparent text-[var(--text-2)] hover:text-[var(--text-1)]'
                }`}
              >
                {label}
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                  typeFilter === key ? 'bg-[var(--iris)] text-white' : 'bg-[var(--bg-sunken)] text-[var(--text-3)]'
                }`}>{typeCounts[key]}</span>
              </button>
            ))}
          </div>
          <div className="relative sm:ml-auto">
            <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-3)]" />
            <input
              type="text"
              placeholder={t('common.search')}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-9 pr-3 py-2 rounded-lg border border-[var(--border-hair)] bg-[var(--bg-canvas)] text-sm text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--iris)] transition-colors w-full sm:w-60"
            />
          </div>
        </div>

        {/* BulkSelectionToolbar */}
        <BulkSelectionToolbar
          selectedCount={selectedCount}
          primaryActionLabel={t('common.delete_selected')}
          onPrimaryAction={handleBulkDelete}
          secondaryActionLabel={t('common.clear')}
          onSecondaryAction={clearSelection}
          selectedLabel={t('common.selected')}
          showInput={false}
        />

        {/* Таблица */}
        <div className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border-hair)]">
                <th className="py-3 px-4 w-8">
                  <input
                    type="checkbox"
                    checked={areAllSelected(filteredContacts.map(c => c.id))}
                    onChange={e => {
                      if (e.target.checked) selectAll(filteredContacts.map(c => c.id));
                      else clearSelection();
                    }}
                    className="h-3.5 w-3.5 rounded"
                  />
                </th>
                <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('contacts.name') || 'Имя'}</th>
                <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('contacts.type_label') || 'Тип'}</th>
                <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] hidden sm:table-cell">{t('contacts.phone') || 'Телефон'}</th>
                <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] hidden md:table-cell">{t('contacts.email') || 'Email'}</th>
                <th className="py-3 px-4 text-right text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredContacts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center text-sm text-[var(--text-3)]">{t('contacts.empty')}</td>
                </tr>
              ) : filteredContacts.map(contact => (
                <tr
                  key={contact.id}
                  className="border-b border-[var(--border-hair)] last:border-0 hover:bg-[var(--bg-sunken)]/30 transition-colors group cursor-pointer"
                  onClick={() => setSelectedContact(contact)}
                >
                  <td className="py-3 px-4" onClick={e => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={isSelected(contact.id)}
                      onChange={e => toggleSelection(contact.id, e.target.checked)}
                      className="h-3.5 w-3.5 rounded"
                    />
                  </td>
                  <td className="py-3 px-4 font-medium text-[var(--text-1)]">{contact.name}</td>
                  <td className="py-3 px-4">
                    <span className={`px-2 py-1 rounded text-xs font-bold ${getTypeStyle(contact.type)}`}>
                      {getTypeLabel(contact.type)}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[var(--text-2)] hidden sm:table-cell">{contact.phone || '—'}</td>
                  <td className="py-3 px-4 text-[var(--text-2)] hidden md:table-cell">{contact.email || '—'}</td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                      <button
                        onClick={() => handleDelete(contact.id)}
                        className="p-1.5 text-[var(--text-3)] hover:text-[var(--coral)] hover:bg-[color:rgba(255,75,75,0.08)] rounded transition-colors"
                        title={t('common.delete')}
                      >
                        <Icon name="trash" className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sheet: выписка по контрагенту */}
      <Sheet
        isOpen={!!selectedContact}
        onClose={() => setSelectedContact(null)}
        title={selectedContact?.name || ''}
        size="lg"
      >
        {selectedContact && (
          <ContactStatement
            contact={selectedContact}
            transactions={transactions}
            invoices={invoices}
            bills={bills}
            onBack={() => setSelectedContact(null)}
            onEdit={() => setEditingContact(selectedContact)}
          />
        )}
      </Sheet>

      {/* Sheet: добавить контрагента */}
      <Sheet isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={t('contacts.add')}>
        <ContactForm
          onSave={handleSaveContact}
          onCancel={() => setIsModalOpen(false)}
        />
      </Sheet>

      {/* Sheet: редактировать контрагента */}
      <Sheet
        isOpen={!!editingContact}
        onClose={() => setEditingContact(null)}
        title={editingContact ? `Редактировать: ${editingContact.name}` : ''}
        size="lg"
      >
        {editingContact && (
          <ContactForm
            initialData={editingContact}
            onSave={handleUpdateContact}
            onCancel={() => setEditingContact(null)}
          />
        )}
      </Sheet>

      <Dialog
        open={confirmDialog.open}
        onOpenChange={(open) => !open && setConfirmDialog({ open: false, message: '', action: null })}
        title={t('common.delete')}
        description={confirmDialog.message}
      >
        <div className="flex justify-end gap-3 mt-2">
          <button
            onClick={() => setConfirmDialog({ open: false, message: '', action: null })}
            className="px-4 py-2 rounded-lg text-sm font-medium text-[var(--text-2)] hover:bg-[var(--bg-sunken)] transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleConfirm}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-[var(--red,#e53935)] text-white hover:opacity-90 transition-opacity"
          >
            {t('common.delete')}
          </button>
        </div>
      </Dialog>
    </>
  );
};
