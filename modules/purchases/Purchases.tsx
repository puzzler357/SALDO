import React, { useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Bill, PurchaseOrder } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { Icon } from '../../components/Icons';
import { Modal } from '../../components/Modal';
import { BillForm } from './components/BillForm';
import { PurchaseOrderForm } from './components/PurchaseOrderForm';
import { PaymentModal } from '../invoices/components/PaymentModal';
import { BillPaper } from './components/BillPaper';
import { useNotification } from '../../context/NotificationContext';
import { SupplyChainGraph } from './components/SupplyChainGraph';

export const Purchases: React.FC = () => {
  const { bills, purchaseOrders, addBill, postBill, payBill, addPurchaseOrder, convertPOtoBill, deletePurchaseOrder, contacts, accounts, settings } = useAccounting();
  const { t } = useLanguage();
  const { notify } = useNotification();
  
  const [activeTab, setActiveTab] = useState<'bills' | 'orders'>('bills');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPOModalOpen, setIsPOModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showGraph, setShowGraph] = useState(false);

  const filteredBills = bills.filter(b => 
    b.supplierName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    b.number.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredPOs = purchaseOrders.filter(p =>
    p.supplierName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.number.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSaveBill = (data: Omit<Bill, 'id' | 'status'>) => {
    addBill(data);
    setIsModalOpen(false);
    notify(t('purchases.bill_created'), 'success');
  };

  const handleSavePO = (data: Omit<PurchaseOrder, 'id'>) => {
    addPurchaseOrder(data);
    setIsPOModalOpen(false);
    notify(t('purchases.po_created'), 'success');
  };

  const handlePost = (id: string) => {
    if (confirm(t('purchases.confirm_post'))) {
      try {
        postBill(id);
        notify(t('purchases.bill_posted'), 'success');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    }
  };

  const handleConvertPO = (id: string) => {
    if (confirm(t('purchases.confirm_convert'))) {
      try {
        convertPOtoBill(id);
        notify(t('purchases.po_converted'), 'success');
        setActiveTab('bills');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    }
  };

  const handlePaymentClick = (bill: Bill) => {
    setSelectedBill(bill);
    setIsPaymentModalOpen(true);
  };

  const handlePrintClick = (bill: Bill) => {
    setSelectedBill(bill);
    setIsPrintModalOpen(true);
  };

  const handlePaymentConfirm = (data: { date: string; amount: number; accountId: string }) => {
    if (!selectedBill) return;
    try {
      payBill(selectedBill.id, data);
      notify(t('purchases.payment_success'), 'success');
      setIsPaymentModalOpen(false);
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const executePrint = () => {
    window.print();
  };

  const getStatusStyle = (status: string) => {
    switch (status) {
      case 'DRAFT': return 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400';
      case 'POSTED': return 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300';
      case 'PAID': return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300';
      case 'SENT': return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300';
      case 'CLOSED': return 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300 line-through';
      default: return 'bg-gray-100';
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{t('purchases.title')}</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm">{t('purchases.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <button 
            onClick={() => setShowGraph(!showGraph)}
            className={`p-2 rounded-lg transition-colors border ${showGraph ? 'bg-primary-500/10 border-primary text-blue-600' : 'bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600'}`}
            title="Supply Chain Graph"
          >
            <Icon name="grid" className="w-5 h-5" />
          </button>
          <div className="relative">
             <input
                type="text"
                placeholder={t('common.search')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500 w-48 sm:w-64"
              />
              <div className="absolute left-3 top-2.5 text-gray-400">
                <Icon name="search" className="w-4 h-4" />
              </div>
          </div>
          {activeTab === 'bills' ? (
            <button 
              onClick={() => setIsModalOpen(true)}
              className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-primary-500 hover:bg-primary-600"
            >
              <Icon name="plus" className="w-5 h-5 mr-2" />
              <span className="hidden sm:inline">{t('purchases.add')}</span>
            </button>
          ) : (
            <button 
              onClick={() => setIsPOModalOpen(true)}
              className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-purple-600 hover:bg-purple-700"
            >
              <Icon name="plus" className="w-5 h-5 mr-2" />
              <span className="hidden sm:inline">{t('purchases.po.add')}</span>
            </button>
          )}
        </div>
      </div>

      {showGraph && (
        <div className="animate-fade-in-up">
          <SupplyChainGraph bills={bills} />
        </div>
      )}

      {/* Tabs */}
      <div className="flex space-x-2 border-b border-gray-300 dark:border-gray-600">
        <button
          onClick={() => setActiveTab('bills')}
          className={`px-4 py-3 text-sm font-medium transition-all flex items-center rounded-t-lg ${
            activeTab === 'bills' 
              ? 'bg-blue-100 text-blue-700 border-b-2 border-blue-600' 
              : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          <Icon name="bag" className="w-4 h-4 mr-2" />
          {t('purchases.tab.bills')}
        </button>
        <button
          onClick={() => setActiveTab('orders')}
          className={`px-4 py-3 text-sm font-medium transition-all flex items-center rounded-t-lg ${
            activeTab === 'orders' 
              ? 'bg-blue-100 text-blue-700 border-b-2 border-blue-600' 
              : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          <Icon name="clipboard" className="w-4 h-4 mr-2" />
          {t('purchases.tab.orders')}
        </button>
      </div>

      {/* Content */}
      <div className="bg-white dark:bg-gray-700 rounded-xl border border-gray-300 dark:border-gray-600 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-800/50 border-b border-gray-300 dark:border-gray-600 text-xs uppercase text-gray-500 dark:text-gray-400">
                <th className="py-3 px-4">{t('purchases.table.number')}</th>
                <th className="py-3 px-4">{t('purchases.supplier')}</th>
                <th className="py-3 px-4">{t('purchases.table.due')}</th>
                <th className="py-3 px-4 text-right">{t('common.amount')}</th>
                <th className="py-3 px-4 text-center">{t('common.status')}</th>
                <th className="py-3 px-4 text-center">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-border dark:divide-dark-border">
              {activeTab === 'bills' ? (
                // BILLS LIST
                filteredBills.length > 0 ? (
                  filteredBills.map(bill => (
                    <tr key={bill.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
                      <td className="py-3 px-4 font-mono text-sm font-medium text-gray-900 dark:text-gray-100">
                        {bill.number}
                      </td>
                      <td className="py-3 px-4 font-medium text-gray-900 dark:text-gray-100">
                        {bill.supplierName}
                      </td>
                      <td className="py-3 px-4 text-sm text-gray-500 dark:text-gray-400">
                        {new Date(bill.dueDate).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-gray-900 dark:text-gray-100">
                        {formatCurrency(bill.total)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className={`px-2 py-1 rounded text-xs font-bold ${getStatusStyle(bill.status)}`}>
                          {bill.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex justify-center space-x-2">
                          <button 
                            onClick={() => handlePrintClick(bill)}
                            className="p-1.5 rounded-md text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700 transition-colors"
                            title={t('common.print')}
                          >
                            <Icon name="document-text" className="w-4 h-4" />
                          </button>

                          {bill.status === 'POSTED' && (
                            <button 
                              onClick={() => handlePaymentClick(bill)}
                              className="p-1.5 rounded-md text-green-600 hover:bg-green-100 dark:hover:bg-green-900/30 transition-colors"
                              title={t('purchases.pay_bill')}
                            >
                              <Icon name="wallet" className="w-4 h-4" />
                            </button>
                          )}

                          {bill.status === 'DRAFT' && (
                            <button 
                              onClick={() => handlePost(bill.id)}
                              className="p-1.5 rounded-md text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors"
                              title={t('purchases.post_bill')}
                            >
                              <Icon name="arrowRight" className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr><td colSpan={6} className="py-8 text-center text-gray-500">{t('purchases.empty')}</td></tr>
                )
              ) : (
                // PURCHASE ORDERS LIST
                filteredPOs.length > 0 ? (
                  filteredPOs.map(po => (
                    <tr key={po.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
                      <td className="py-3 px-4 font-mono text-sm font-medium text-gray-900 dark:text-gray-100">
                        {po.number}
                      </td>
                      <td className="py-3 px-4 font-medium text-gray-900 dark:text-gray-100">
                        {po.supplierName}
                      </td>
                      <td className="py-3 px-4 text-sm text-gray-500 dark:text-gray-400">
                        {new Date(po.expectedDate).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-gray-900 dark:text-gray-100">
                        {formatCurrency(po.total)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className={`px-2 py-1 rounded text-xs font-bold ${getStatusStyle(po.status)}`}>
                          {po.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex justify-center space-x-2">
                          {po.status === 'SENT' && (
                            <button 
                              onClick={() => handleConvertPO(po.id)}
                              className="p-1.5 rounded-md text-purple-600 hover:bg-purple-100 dark:hover:bg-purple-900/30 transition-colors"
                              title={t('purchases.po.convert')}
                            >
                              <Icon name="arrowRight" className="w-4 h-4" />
                            </button>
                          )}
                          <button 
                            onClick={() => { if(confirm(t('common.delete_confirm'))) deletePurchaseOrder(po.id); }}
                            className="p-1.5 rounded-md text-red-500 hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors"
                          >
                            <Icon name="trash" className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr><td colSpan={6} className="py-8 text-center text-gray-500">{t('purchases.empty')}</td></tr>
                )
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={t('purchases.add')}
      >
        <BillForm 
          onSave={handleSaveBill} 
          onCancel={() => setIsModalOpen(false)} 
          contacts={contacts}
          accounts={accounts}
        />
      </Modal>

      <Modal
        isOpen={isPOModalOpen}
        onClose={() => setIsPOModalOpen(false)}
        title={t('purchases.po.add')}
      >
        <PurchaseOrderForm 
          onSave={handleSavePO} 
          onCancel={() => setIsPOModalOpen(false)} 
          contacts={contacts}
        />
      </Modal>

      <Modal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        title={t('purchases.pay_bill')}
      >
        {selectedBill && (
           <PaymentModal
            invoice={selectedBill as any} 
            accounts={accounts}
            onConfirm={handlePaymentConfirm}
            onCancel={() => setIsPaymentModalOpen(false)}
            type="OUTGOING"
          />
        )}
      </Modal>

      {/* Print Preview Modal */}
      {isPrintModalOpen && selectedBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="relative w-full max-w-4xl h-[90vh] bg-gray-100 dark:bg-gray-900 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex justify-between items-center p-4 bg-white dark:bg-gray-700 border-b border-gray-300 dark:border-gray-600">
              <h3 className="font-bold text-lg text-gray-900 dark:text-gray-100">{t('common.view')}</h3>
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
                <BillPaper bill={selectedBill} settings={settings} />
              </div>
            </div>
          </div>
          
          <style>{`
            @media print {
              body * { visibility: hidden; }
              #bill-print-area, #bill-print-area * { visibility: visible; }
              #bill-print-area {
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

