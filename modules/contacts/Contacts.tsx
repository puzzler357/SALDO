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
import { AppShell } from '../../components/layout/AppShell';
import { EntityList } from '../../components/layout/EntityList';
import { DetailCanvas } from '../../components/layout/DetailCanvas';
import { InspectorPanel } from '../../components/layout/InspectorPanel';
import { NavRail } from '../../components/layout/NavRail';
import { HeaderRail } from '../../components/layout/HeaderRail';
import { TasksDock } from '../../components/layout/TasksDock';

export const Contacts: React.FC = () => {
  const { contacts, addContact, updateContact, deleteContact, transactions, invoices, bills } = useAccounting();
  const { t } = useLanguage();
  const { notify } = useNotification();

  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const {
    selectedIds: selectedContactIds,
    selectedCount,
    clearSelection,
    toggleSelection,
    removeSelection,
    isSelected,
  } = useSelectableIds();

  const filteredContacts = useMemo(() => {
    return contacts.filter(c => 
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.phone?.includes(searchQuery)
    );
  }, [contacts, searchQuery]);

  const handleSaveContact = (data: Omit<Contact, 'id'>) => {
    addContact(data);
    setIsModalOpen(false);
    notify('Contact added successfully', 'success');
  };

  const handleDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (confirm(t('common.delete_confirm'))) {
      deleteContact(id);
      removeSelection(id);
      notify('Contact deleted', 'success');
    }
  };

  const handleBulkDelete = () => {
    if (selectedContactIds.length === 0) return;

    if (!confirm(t('common.delete_confirm'))) return;

    selectedContactIds.forEach((id) => deleteContact(id));
    clearSelection();
    notify('Contacts deleted', 'success');
  };

  return (
    <AppShell
      navRail={<NavRail isOpen={true} setIsOpen={() => {}} currentPage="contacts" onNavigate={() => {}} onOpenHelp={() => {}} />}
      headerRail={<HeaderRail currentPath="/contacts" onOpenNav={() => {}} onOpenCopilot={() => {}} isCopilotOpen={false} />}
      tasksDock={<TasksDock />}
    >
      <div className="flex flex-1 min-h-0">
        <EntityList
          title={t('contacts.title')}
          count={filteredContacts.length}
          onCreate={() => setIsModalOpen(true)}
          searchQuery={searchQuery}
          onSearch={setSearchQuery}
          filters={null}
        >
          {filteredContacts.length === 0 ? (
            <div className="py-12 text-center text-[var(--text-2)]">{t('contacts.empty')}</div>
          ) : (
            filteredContacts.map(contact => (
              <div 
                key={contact.id}
                onClick={() => setSelectedContact(contact)}
                className="flex flex-col gap-2 p-4 border-b border-[var(--border-hair)] cursor-pointer group hover:bg-[var(--bg-sunken)]"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isSelected(contact.id)}
                    onChange={e => { e.stopPropagation(); toggleSelection(contact.id, e.target.checked); }}
                    className="h-4 w-4 rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
                  />
                  <span className="font-bold text-[var(--text-1)]">{contact.name}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wide ${contact.type === 'CUSTOMER' ? 'bg-[color:var(--iris)]/15 text-[var(--iris)]' : contact.type === 'SUPPLIER' ? 'bg-[color:var(--amber)]/15 text-[var(--amber)]' : 'bg-[color:var(--iris)]/15 text-[var(--iris)]'}`}>
                    {contact.type}
                  </span>
                </div>
                <div className="flex gap-4 text-sm text-[var(--text-2)]">
                  {contact.phone && <div className="flex items-center"><Icon name="people" className="w-4 h-4 mr-2 opacity-70" /> {contact.phone}</div>}
                  {contact.email && <div className="flex items-center"><span className="w-4 h-4 mr-2 flex items-center justify-center opacity-70">@</span> {contact.email}</div>}
                </div>
                <div className="flex justify-between items-center mt-2">
                  <span className="text-xs text-[var(--text-3)]">{t('contacts.analytics_hint')}</span>
                  <button 
                    onClick={e => handleDelete(e, contact.id)}
                    className="p-1.5 text-[var(--text-2)] hover:text-[var(--coral)] rounded-md hover:bg-[color:var(--coral)]/12 transition-colors opacity-0 group-hover:opacity-100"
                  >
                    <Icon name="trash" className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </EntityList>
        <DetailCanvas>
          {selectedContact ? (
            <ContactStatement 
              contact={selectedContact} 
              transactions={transactions}
              invoices={invoices}
              bills={bills}
              onBack={() => setSelectedContact(null)} 
            />
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-[var(--text-2)]">{t('contacts.select_contact')}</div>
          )}
        </DetailCanvas>
        <InspectorPanel>
          {/* Метаданные, вложения, история изменений, CoPilotCard — TODO */}
        </InspectorPanel>
      </div>
      <Sheet
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={t('contacts.add')}
      >
        <ContactForm 
          onSave={handleSaveContact} 
          onCancel={() => setIsModalOpen(false)} 
        />
      </Sheet>
    </AppShell>
  );
};