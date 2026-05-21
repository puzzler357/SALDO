import React, { useMemo, useState } from 'react';
import { Contact, Transaction, Invoice, Bill } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { useLanguage } from '../../../context/LanguageContext';
import { Icon } from '../../../components/Icons';
import { JournalTable } from '../../accounting/components/JournalTable';
import { useAccounting } from '../../../context/AccountingContext';
import { ContactStatementPaper } from './ContactStatementPaper';

interface ContactStatementProps {
  contact: Contact;
  transactions: Transaction[];
  invoices: Invoice[];
  bills: Bill[];
  onBack: () => void;
}

export const ContactStatement: React.FC<ContactStatementProps> = ({ contact, transactions, invoices, bills, onBack }) => {
  const { t } = useLanguage();
  const { settings } = useAccounting();
  const [activeTab, setActiveTab] = useState<'overview' | 'history'>('overview');
  const [isPrintPreview, setIsPrintPreview] = useState(false);

  // Filter transactions
  const relatedTransactions = useMemo(() => {
    return transactions
      .filter(t => t.contactId === contact.id)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()); // Ascending for Statement logic
  }, [transactions, contact.id]);

  // Analytics
  const analytics = useMemo(() => {
    const today = new Date();
    const getDaysOverdue = (due: string) => Math.ceil((today.getTime() - new Date(due).getTime()) / (1000 * 60 * 60 * 24));

    let totalInvoiced = 0;
    let totalBalance = 0;
    const aging = { current: 0, d30: 0, d60: 0, d90plus: 0 };

    if (contact.type === 'CUSTOMER' || contact.type === 'BOTH') {
      const custInvoices = invoices.filter(i => i.contactId === contact.id && i.status !== 'VOID');
      totalInvoiced = custInvoices.reduce((sum, i) => sum + i.total, 0);
      
      const unpaid = custInvoices.filter(i => i.status === 'POSTED');
      totalBalance = unpaid.reduce((sum, i) => sum + i.total, 0);

      unpaid.forEach(inv => {
        const days = getDaysOverdue(inv.dueDate);
        if (days <= 0) aging.current += inv.total;
        else if (days <= 30) aging.d30 += inv.total;
        else if (days <= 60) aging.d60 += inv.total;
        else aging.d90plus += inv.total;
      });
    }

    let totalBilled = 0;
    let totalDebt = 0;
    
    if (contact.type === 'SUPPLIER' || contact.type === 'BOTH') {
      const suppBills = bills.filter(b => b.contactId === contact.id && b.status !== 'VOID');
      totalBilled = suppBills.reduce((sum, b) => sum + b.total, 0);
      
      const unpaid = suppBills.filter(b => b.status === 'POSTED');
      totalDebt = unpaid.reduce((sum, b) => sum + b.total, 0);

      if (contact.type === 'SUPPLIER') {
         totalInvoiced = totalBilled;
         totalBalance = totalDebt; 
         
         unpaid.forEach(bill => {
            const days = getDaysOverdue(bill.dueDate);
            if (days <= 0) aging.current += bill.total;
            else if (days <= 30) aging.d30 += bill.total;
            else if (days <= 60) aging.d60 += bill.total;
            else aging.d90plus += bill.total;
         });
      }
    }

    return { totalInvoiced, totalBalance, aging };
  }, [contact, invoices, bills]);

  const isPositiveBalanceBad = contact.type === 'SUPPLIER'; 
  const balanceColor = analytics.totalBalance > 0 
    ? (isPositiveBalanceBad ? 'text-red-600' : 'text-green-600') 
    : 'text-gray-600';

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-gray-800 p-6 rounded-xl border border-light-border dark:border-gray-700 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center">
        <div className="flex items-center space-x-4">
          <button onClick={onBack} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors">
            <Icon name="arrowRight" className="w-5 h-5 transform rotate-180" />
          </button>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{contact.name}</h1>
              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${
                contact.type === 'CUSTOMER' ? 'bg-blue-100 text-blue-700' : 
                contact.type === 'SUPPLIER' ? 'bg-orange-100 text-orange-700' : 'bg-purple-100 text-purple-700'
              }`}>
                {contact.type}
              </span>
            </div>
            <div className="text-sm text-gray-500 dark:text-gray-400 mt-1 flex gap-4">
              {contact.phone && <span>📞 {contact.phone}</span>}
              {contact.email && <span>✉️ {contact.email}</span>}
            </div>
          </div>
        </div>
        <button 
          onClick={() => setIsPrintPreview(true)}
          className="flex items-center px-4 py-2 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-lg text-sm font-medium transition-colors text-gray-900 dark:text-gray-100"
        >
          <Icon name="document-text" className="w-4 h-4 mr-2" />
          {t('reports.print')} / Акт сверки
        </button>
      </div>

      {/* Tabs */}
      <div className="flex space-x-2 border-b border-light-border dark:border-dark-border">
        <button
          onClick={() => setActiveTab('overview')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'overview' ? 'bg-blue-100 text-blue-700 border-b-2 border-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          Обзор и Аналитика
        </button>
        <button
          onClick={() => setActiveTab('history')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'history' ? 'bg-blue-100 text-blue-700 border-b-2 border-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          История операций ({relatedTransactions.length})
        </button>
      </div>

      {/* Content */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-light-border dark:border-gray-700 shadow-sm min-h-[400px]">
        {activeTab === 'overview' && (
          <div className="p-6 space-y-8">
            {/* KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-4 bg-gray-50 dark:bg-gray-700 rounded-xl border border-light-border dark:border-gray-600">
                <div className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1">
                  {contact.type === 'SUPPLIER' ? 'Всего Закуплено' : 'Всего Продано'}
                </div>
                <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                  {formatCurrency(analytics.totalInvoiced)}
                </div>
              </div>
              
              <div className="p-4 bg-gray-50 dark:bg-gray-700 rounded-xl border border-light-border dark:border-gray-600">
                <div className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1">
                  Всего Оплачено
                </div>
                <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                  {formatCurrency(analytics.totalInvoiced - analytics.totalBalance)}
                </div>
              </div>

              <div className={`p-4 rounded-xl border ${analytics.totalBalance > 0 ? 'bg-red-50 dark:bg-red-900/10 border-red-100 dark:border-red-800' : 'bg-green-50 dark:bg-green-900/10 border-green-100 dark:border-green-800'}`}>
                <div className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1">
                  {contact.type === 'SUPPLIER' ? 'Наш Долг (Кредиторка)' : 'Долг Клиента (Дебиторка)'}
                </div>
                <div className={`text-2xl font-bold ${balanceColor}`}>
                  {formatCurrency(analytics.totalBalance)}
                </div>
              </div>
            </div>

            {/* Aging Analysis */}
            {analytics.totalBalance > 0 && (
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">Анализ задолженности (Aging)</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-green-50 dark:bg-green-900/20 p-3 rounded-lg text-center">
                    <div className="text-xs text-gray-500">Текущая (0-7 дн)</div>
                    <div className="font-bold text-green-700 dark:text-green-400">{formatCurrency(analytics.aging.current)}</div>
                  </div>
                  <div className="bg-yellow-50 dark:bg-yellow-900/20 p-3 rounded-lg text-center">
                    <div className="text-xs text-gray-500">1-30 Дней</div>
                    <div className="font-bold text-yellow-700 dark:text-yellow-400">{formatCurrency(analytics.aging.d30)}</div>
                  </div>
                  <div className="bg-orange-50 dark:bg-orange-900/20 p-3 rounded-lg text-center">
                    <div className="text-xs text-gray-500">31-60 Дней</div>
                    <div className="font-bold text-orange-700 dark:text-orange-400">{formatCurrency(analytics.aging.d60)}</div>
                  </div>
                  <div className="bg-red-50 dark:bg-red-900/20 p-3 rounded-lg text-center">
                    <div className="text-xs text-gray-500">Просрочено 90+</div>
                    <div className="font-bold text-red-700 dark:text-red-400">{formatCurrency(analytics.aging.d90plus)}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'history' && (
          // Reverse sort for display, as JournalTable expects newest first generally, or we just pass it
          // relatedTransactions is sorted Ascending for Statement logic. Reverse for Table view.
          <JournalTable transactions={[...relatedTransactions].reverse()} onVoid={() => {}} />
        )}
      </div>

      {/* Print Preview Modal */}
      {isPrintPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="relative w-full max-w-4xl h-[90vh] bg-gray-100 dark:bg-gray-900 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex justify-between items-center p-4 bg-white dark:bg-gray-800 border-b border-light-border dark:border-gray-700">
              <h3 className="font-bold text-lg text-gray-900 dark:text-gray-100">Просмотр: Акт сверки</h3>
              <div className="flex gap-2">
                <button onClick={handlePrint} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center">
                  <Icon name="document-text" className="w-4 h-4 mr-2" />
                  Печать
                </button>
                <button onClick={() => setIsPrintPreview(false)} className="p-2 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300">
                  <Icon name="close" className="w-6 h-6" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-8 flex justify-center bg-gray-500/10">
              <div className="shadow-lg">
                <ContactStatementPaper 
                  contact={contact} 
                  transactions={relatedTransactions} // Ascending order
                  settings={settings}
                />
              </div>
            </div>
          </div>
          
          <style>{`
            @media print {
              body * { visibility: hidden; }
              #statement-print-area, #statement-print-area * { visibility: visible; }
              #statement-print-area {
                position: absolute;
                left: 0; top: 0; width: 100%; margin: 0; padding: 20px;
                background: white !important; color: black !important;
                box-shadow: none !important;
              }
              ::-webkit-scrollbar { display: none; }
            }
          `}</style>
        </div>
      )}
    </div>
  );
};