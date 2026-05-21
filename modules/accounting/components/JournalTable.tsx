import React from 'react';
import { Transaction } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { Icon } from '../../../components/Icons';
import { useLanguage } from '../../../context/LanguageContext';

interface JournalTableProps {
  transactions: Transaction[];
  onVoid: (id: string) => void;
  onView?: (transaction: Transaction) => void;
}

export const JournalTable: React.FC<JournalTableProps> = ({ transactions, onVoid, onView }) => {
  const { t } = useLanguage();

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 text-sm">
            <th className="py-3 px-4 font-semibold w-28">{t('common.date')}</th>
            <th className="py-3 px-4 font-semibold">{t('common.description')}</th>
            <th className="py-3 px-4 font-semibold">{t('accounting.form.debit')} / {t('accounting.form.credit')}</th>
            <th className="py-3 px-4 font-semibold text-right">{t('common.amount')} (Base)</th>
            <th className="py-3 px-4 font-semibold text-center w-20">{t('common.status')}</th>
            <th className="py-3 px-4 font-semibold w-20 text-center">{t('common.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {transactions.map((tx) => {
            const isVoided = tx.status === 'VOIDED';
            const isVoidEntry = tx.status === 'VOID';
            const isForeign = tx.currency && tx.currency !== 'TMT';

            return (
              <tr 
                key={tx.id} 
                className={`border-b border-gray-300 dark:border-gray-600 last:border-0 transition-colors group cursor-pointer ${
                  isVoided ? 'bg-gray-50 dark:bg-gray-900 opacity-60' : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'
                }`}
                onClick={() => onView && onView(tx)}
              >
                <td className="py-3 px-4 text-gray-900 dark:text-gray-100 text-sm whitespace-nowrap">
                  {new Date(tx.date).toLocaleDateString()}
                </td>
                <td className="py-3 px-4 text-gray-900 dark:text-gray-100">
                  <div className={`font-medium ${isVoided ? 'line-through' : ''}`}>{tx.description}</div>
                  <div className="flex items-center gap-2">
                    {tx.reference && (
                      <div className="text-xs text-gray-500 dark:text-gray-400">#{tx.reference}</div>
                    )}
                    {isForeign && (
                      <span className="text-xs bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-400 px-1.5 rounded font-mono">
                        {formatCurrency(tx.amount / (tx.exchangeRate || 1), tx.currency)} @ {tx.exchangeRate}
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-3 px-4">
                  <div className="flex items-center text-sm">
                    <span className="font-mono text-gray-900 dark:text-gray-100 bg-gray-100 dark:bg-gray-700 px-1 rounded" title={t('accounting.debit')}>
                      {tx.debitAccountName}
                    </span>
                    <Icon name="arrowRight" className="w-4 h-4 mx-2 text-light-textSec" />
                    <span className="font-mono text-gray-900 dark:text-gray-100 bg-gray-100 dark:bg-gray-700 px-1 rounded" title={t('accounting.credit')}>
                      {tx.creditAccountName}
                    </span>
                  </div>
                </td>
                <td className={`py-3 px-4 text-right font-bold ${isVoidEntry ? 'text-red-500' : 'text-gray-900 dark:text-gray-100'}`}>
                  {formatCurrency(tx.amount)}
                </td>
                <td className="py-3 px-4 text-center">
                   {isVoided && (
                     <span className="px-2 py-0.5 rounded text-xs font-bold bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300">
                       VOIDED
                     </span>
                   )}
                   {isVoidEntry && (
                     <span className="px-2 py-0.5 rounded text-xs font-bold bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-300">
                       REFUND
                     </span>
                   )}
                </td>
                <td className="py-3 px-4 text-center">
                  <div className="flex justify-center items-center space-x-2" onClick={(e) => e.stopPropagation()}>
                    <button 
                      onClick={() => onView && onView(tx)}
                      className="p-1.5 rounded-md text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all"
                      title={t('common.view')}
                    >
                      <Icon name="document-text" className="w-4 h-4" />
                    </button>
                    {!isVoided && !isVoidEntry && (
                      <button 
                        onClick={() => onVoid(tx.id)}
                        className="p-1.5 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 opacity-0 group-hover:opacity-100 transition-all"
                        title={t('accounting.void')}
                      >
                        <Icon name="close" className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
          {transactions.length === 0 && (
            <tr>
              <td colSpan={6} className="py-8 text-center text-gray-500 dark:text-gray-400">
                {t('journal.empty')}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};


