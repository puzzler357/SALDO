import React, { useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Invoice } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { Icon } from '../../components/Icons';
import { Modal } from '../../components/Modal';
import { InvoiceForm } from './components/InvoiceForm';
import { InvoicePaper } from './components/InvoicePaper';
import { PaymentModal } from './components/PaymentModal';
import { useNotification } from '../../context/NotificationContext';

export const Invoices: React.FC = () => {
  const { invoices, addInvoice, postInvoice, payInvoice, voidInvoice, settings, accounts } = useAccounting();
  const { t } = useLanguage();
  const { notify } = useNotification();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredInvoices = invoices.filter(inv => 
    inv.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    inv.number.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSaveInvoice = (data: Omit<Invoice, 'id' | 'status'>) => {
    addInvoice(data);
    setIsModalOpen(false);
    notify(t('invoices.status.draft'), 'success');
  };

  const handlePost = (id: string) => {
    if (confirm(t('invoices.post_confirm'))) {
      try {
        postInvoice(id);
        notify(t('invoices.status.posted'), 'success');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    }
  };

  const handlePaymentClick = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setIsPaymentModalOpen(true);
  };

  const handlePaymentConfirm = (data: { date: string; amount: number; accountId: string }) => {
    if (!selectedInvoice) return;
    try {
      payInvoice(selectedInvoice.id, data);
      notify(t('invoices.status.paid'), 'success');
      setIsPaymentModalOpen(false);
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handlePrint = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setIsPrintModalOpen(true);
  };

  const executePrint = () => {
    window.print();
  };

  const getStatusStyle = (status: string) => {
    switch (status) {
      case 'DRAFT': return 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400';
      case 'POSTED': return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300';
      case 'PAID': return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300';
      case 'VOID': return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300 line-through';
      default: return 'bg-gray-100';
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-light-text dark:text-dark-text">{t('invoices.title')}</h1>
          <p className="text-light-textSec dark:text-dark-textSec text-sm">{t('invoices.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <div className="relative">
             <input
                type="text"
                placeholder={t('common.search')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-2 bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-lg text-sm text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary w-48 sm:w-64"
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
            <span className="hidden sm:inline">{t('invoices.new')}</span>
          </button>
        </div>
      </div>

      <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-800/50 border-b border-light-border dark:border-dark-border text-xs uppercase text-light-textSec dark:text-dark-textSec">
                <th className="py-3 px-4">{t('invoices.table.number')}</th>
                <th className="py-3 px-4">{t('common.date')}</th>
                <th className="py-3 px-4">{t('invoices.table.customer')}</th>
                <th className="py-3 px-4 text-right">{t('common.amount')}</th>
                <th className="py-3 px-4 text-center">{t('common.status')}</th>
                <th className="py-3 px-4 text-center">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-border dark:divide-dark-border">
              {filteredInvoices.map(inv => (
                <tr key={inv.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
                  <td className="py-3 px-4 font-mono text-sm font-medium text-light-text dark:text-dark-text">
                    {inv.number}
                  </td>
                  <td className="py-3 px-4 text-sm text-light-textSec dark:text-dark-textSec">
                    {new Date(inv.date).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4 font-medium text-light-text dark:text-dark-text">
                    {inv.customerName}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-light-text dark:text-dark-text">
                    {formatCurrency(inv.total)}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span className={`px-2 py-1 rounded text-xs font-bold ${getStatusStyle(inv.status)}`}>
                      {t(`invoices.status.${inv.status.toLowerCase()}` as any)}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center">
                    <div className="flex justify-center space-x-2">
                      <button 
                        onClick={() => handlePrint(inv)}
                        className="p-1.5 rounded-md text-gray-700 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-200 transition-colors"
                        title={t('common.print')}
                      >
                        <Icon name="document-text" className="w-4 h-4" />
                      </button>
                      
                      {inv.status === 'POSTED' && (
                        <button 
                          onClick={() => handlePaymentClick(inv)}
                          className="p-1.5 rounded-md text-green-600 hover:bg-green-100 hover:text-green-700 dark:text-green-500 dark:hover:bg-green-900/30 dark:hover:text-green-400 transition-colors"
                          title={t('invoices.action.pay')}
                        >
                          <Icon name="wallet" className="w-4 h-4" />
                        </button>
                      )}

                      {inv.status === 'DRAFT' && (
                        <button 
                          onClick={() => handlePost(inv.id)}
                          className="p-1.5 rounded-md text-blue-600 hover:bg-blue-100 hover:text-blue-700 dark:text-blue-500 dark:hover:bg-blue-900/30 dark:hover:text-blue-400 transition-colors"
                          title={t('invoices.action.post')}
                        >
                          <Icon name="arrowRight" className="w-4 h-4" />
                        </button>
                      )}
                      
                      {inv.status !== 'VOID' && inv.status !== 'PAID' && (
                        <button 
                          onClick={() => voidInvoice(inv.id)}
                          className="p-1.5 rounded-md text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-500 dark:hover:bg-red-900/20 dark:hover:text-red-400 transition-colors"
                          title={t('invoices.action.void')}
                        >
                          <Icon name="close" className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredInvoices.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-gray-500">{t('invoices.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Forms Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={t('invoices.new')}
      >
        <InvoiceForm 
          onSave={handleSaveInvoice} 
          onCancel={() => setIsModalOpen(false)} 
        />
      </Modal>

      {/* Payment Modal */}
      <Modal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        title={t('invoices.action.pay')}
      >
        {selectedInvoice && (
          <PaymentModal
            invoice={selectedInvoice}
            accounts={accounts}
            onConfirm={handlePaymentConfirm}
            onCancel={() => setIsPaymentModalOpen(false)}
          />
        )}
      </Modal>

      {/* Print Preview Modal */}
      {isPrintModalOpen && selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="relative w-full max-w-4xl h-[90vh] bg-gray-100 dark:bg-gray-900 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex justify-between items-center p-4 bg-white dark:bg-dark-card border-b border-light-border dark:border-dark-border">
              <h3 className="font-bold text-lg text-light-text dark:text-dark-text">{t('common.view')}</h3>
              <div className="flex gap-2">
                <button onClick={executePrint} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center">
                  <Icon name="document-text" className="w-4 h-4 mr-2" />
                  {t('common.print')}
                </button>
                <button onClick={() => setIsPrintModalOpen(false)} className="p-2 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300">
                  <Icon name="close" className="w-6 h-6" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-8 flex justify-center bg-gray-500/10">
              <div className="shadow-lg">
                <InvoicePaper invoice={selectedInvoice} settings={settings} />
              </div>
            </div>
          </div>
          
          {/* Global Print Styles to ensure only invoice prints */}
          <style>{`
            @media print {
              body * {
                visibility: hidden;
              }
              #invoice-print-area, #invoice-print-area * {
                visibility: visible;
              }
              #invoice-print-area {
                position: absolute;
                left: 0;
                top: 0;
                width: 100%;
                margin: 0;
                padding: 20px;
                background: white !important;
                color: black !important;
                box-shadow: none !important;
              }
              /* Hide scrollbars */
              ::-webkit-scrollbar { display: none; }
            }
          `}</style>
        </div>
      )}
    </div>
  );
};