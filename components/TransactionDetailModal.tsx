import React from 'react';
import { Transaction, Account } from '../types';
import { Modal } from './Modal';
import { formatCurrency } from '../utils/formatters';
import { Icon } from './Icons';
import { useLanguage } from '../context/LanguageContext';

interface TransactionDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaction: Transaction | null;
  accounts: Account[]; // To resolve account codes/names if needed
  companyName: string;
}

export const TransactionDetailModal: React.FC<TransactionDetailModalProps> = ({ 
  isOpen, 
  onClose, 
  transaction, 
  accounts,
  companyName
}) => {
  const { t } = useLanguage();

  if (!transaction) return null;

  const handlePrint = () => {
    window.print();
  };

  const debitAcc = accounts.find(a => a.id === transaction.debitAccountId);
  const creditAcc = accounts.find(a => a.id === transaction.creditAccountId);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('accounting.voucher_view')}>
      <div className="space-y-6" id="printable-voucher">
        
        {/* Printable Header - Visible mostly in Print */}
        <div className="hidden print:block text-center border-b border-gray-300 pb-4 mb-4">
          <h1 className="text-xl font-bold uppercase tracking-widest">{companyName}</h1>
          <h2 className="text-lg font-semibold mt-2">{t('voucher.title')}</h2>
        </div>

        {/* Voucher Info */}
        <div className="flex justify-between items-start bg-gray-50 dark:bg-gray-800 p-4 rounded-lg print:bg-white print:border print:border-gray-300">
          <div>
            <div className="text-sm text-gray-500 dark:text-gray-400">{t('common.date')}</div>
            <div className="font-mono font-medium text-lg dark:text-white">
              {new Date(transaction.date).toLocaleDateString()}
            </div>
          </div>
          <div className="text-right">
            <div className="text-sm text-gray-500 dark:text-gray-400">{t('voucher.ref')}</div>
            <div className="font-mono font-medium text-lg dark:text-white">
              {transaction.reference || `#${transaction.id.slice(-6)}`}
            </div>
          </div>
        </div>

        {/* Amount Box */}
        <div className="text-center py-6 border-y border-dashed border-gray-300 dark:border-gray-700">
          <div className="text-sm text-gray-500 dark:text-gray-400 mb-1">{t('common.amount')}</div>
          <div className="text-3xl font-bold text-primary dark:text-blue-400 font-mono">
            {formatCurrency(transaction.amount)}
          </div>
        </div>

        {/* Accounts Matrix */}
        <div className="grid grid-cols-2 gap-0 border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
          {/* Debit Side */}
          <div className="p-4 bg-green-50/50 dark:bg-green-900/10 border-r border-gray-200 dark:border-gray-700">
            <div className="text-xs font-bold text-green-700 dark:text-green-400 uppercase tracking-wider mb-2">{t('accounting.debit')}</div>
            <div className="font-mono text-lg font-bold text-gray-800 dark:text-gray-200">
              {debitAcc?.code || transaction.debitAccountName}
            </div>
            <div className="text-sm text-gray-600 dark:text-gray-400 mt-1">
              {debitAcc?.name}
            </div>
          </div>

          {/* Credit Side */}
          <div className="p-4 bg-red-50/50 dark:bg-red-900/10">
            <div className="text-xs font-bold text-red-700 dark:text-red-400 uppercase tracking-wider mb-2">{t('accounting.credit')}</div>
            <div className="font-mono text-lg font-bold text-gray-800 dark:text-gray-200">
              {creditAcc?.code || transaction.creditAccountName}
            </div>
            <div className="text-sm text-gray-600 dark:text-gray-400 mt-1">
              {creditAcc?.name}
            </div>
          </div>
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">{t('common.description')}</label>
          <div className="p-3 bg-gray-50 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200">
            {transaction.description}
          </div>
        </div>

        {/* Status Badge */}
        {transaction.status === 'VOIDED' && (
           <div className="p-2 bg-red-100 text-red-800 text-center font-bold border border-red-300 rounded">
             {t('status.voided')}
           </div>
        )}
        {transaction.status === 'VOID' && (
           <div className="p-2 bg-gray-100 text-gray-800 text-center font-bold border border-gray-300 rounded">
             {t('status.reversal')}
           </div>
        )}

        {/* Signatures Area (Print Only) */}
        <div className="hidden print:flex justify-between pt-16 mt-8">
          <div className="text-center">
            <div className="w-40 border-t border-black mb-2"></div>
            <div className="text-xs">{t('voucher.accountant')}</div>
          </div>
          <div className="text-center">
            <div className="w-40 border-t border-black mb-2"></div>
            <div className="text-xs">{t('voucher.manager')}</div>
          </div>
        </div>

        {/* Actions (Hidden on Print) */}
        <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800 print:hidden">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            {t('common.close')}
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center px-4 py-2 rounded-lg text-sm font-medium bg-gray-800 text-white hover:bg-black transition-colors"
          >
            <Icon name="document-text" className="w-4 h-4 mr-2" />
            {t('common.print')}
          </button>
        </div>
      </div>
      
      {/* Print Styles Injection */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-voucher, #printable-voucher * {
            visibility: visible;
          }
          /* Center the modal content on page */
          #printable-voucher {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 20px;
            background: white;
            color: black;
            border: none;
          }
          /* Hide buttons */
          button {
            display: none !important;
          }
        }
      `}</style>
    </Modal>
  );
};