import React, { useState, useMemo } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Contact } from '../../types';
import { Icon } from '../../components/Icons';
import { Modal } from '../../components/Modal';
import { ContactForm } from './components/ContactForm';
import { ContactStatement } from './components/ContactStatement';
import { useNotification } from '../../context/NotificationContext';

export const Contacts: React.FC = () => {
  const { contacts, addContact, updateContact, deleteContact, transactions, invoices, bills } = useAccounting();
  const { t } = useLanguage();
  const { notify } = useNotification();

  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);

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
      notify('Contact deleted', 'success');
    }
  };

  if (selectedContact) {
    return (
      <div className="p-4 md:p-6">
        <ContactStatement 
          contact={selectedContact} 
          transactions={transactions}
          invoices={invoices}
          bills={bills}
          onBack={() => setSelectedContact(null)} 
        />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-light-text dark:text-dark-text">{t('contacts.title')}</h1>
          <p className="text-light-textSec dark:text-dark-textSec text-sm">{t('contacts.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <div className="relative">
             <input
                type="text"
                placeholder={t('common.search')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-2 bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-lg text-sm text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary w-full sm:w-64"
              />
              <div className="absolute left-3 top-2.5 text-gray-400">
                <Icon name="search" className="w-4 h-4" />
              </div>
          </div>
          <button 
            onClick={() => setIsModalOpen(true)}
            className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-primary-500 hover:bg-primary-600"
          >
            <Icon name="plus" className="w-5 h-5 mr-2" />
            <span className="hidden sm:inline">{t('contacts.add')}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredContacts.map(contact => (
          <div 
            key={contact.id}
            onClick={() => setSelectedContact(contact)}
            className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-light-border dark:border-gray-700 shadow-sm hover:shadow-md transition-shadow cursor-pointer group"
          >
            <div className="flex justify-between items-start mb-2">
              <div className="font-bold text-lg text-gray-900 dark:text-gray-100 truncate pr-2">{contact.name}</div>
              <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wide ${contact.type === 'CUSTOMER' ? 'bg-blue-100 text-blue-700' : contact.type === 'SUPPLIER' ? 'bg-orange-100 text-orange-700' : 'bg-purple-100 text-purple-700'}`}>
                {contact.type}
              </span>
            </div>
            
            <div className="space-y-1 text-sm text-gray-500 dark:text-gray-400">
              {contact.phone && <div className="flex items-center"><Icon name="people" className="w-4 h-4 mr-2 opacity-70" /> {contact.phone}</div>}
              {contact.email && <div className="flex items-center"><span className="w-4 h-4 mr-2 flex items-center justify-center opacity-70">@</span> {contact.email}</div>}
            </div>

            <div className="mt-4 pt-3 border-t border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <span className="text-xs text-gray-400">{t('contacts.analytics_hint')}</span>
              <button 
                onClick={(e) => handleDelete(e, contact.id)}
                className="p-1.5 text-gray-400 hover:text-red-500 rounded-md hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors opacity-0 group-hover:opacity-100"
              >
                <Icon name="trash" className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
        
        {filteredContacts.length === 0 && (
          <div className="col-span-full py-12 text-center text-gray-500">
            {t('contacts.empty')}
          </div>
        )}
      </div>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={t('contacts.add')}
      >
        <ContactForm 
          onSave={handleSaveContact} 
          onCancel={() => setIsModalOpen(false)} 
        />
      </Modal>
    </div>
  );
};