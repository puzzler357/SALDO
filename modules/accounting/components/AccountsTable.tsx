import React from 'react';
import { Account } from '../../../types';
import { formatCurrency, getAccountTypeColor, getAccountTypeLabel } from '../../../utils/formatters';
import { Icon } from '../../../components/Icons';
import { useLanguage } from '../../../context/LanguageContext';

interface AccountsTableProps {
  accounts: Account[];
  onDelete: (id: string) => void;
  onView: (account: Account) => void;
}

export const AccountsTable: React.FC<AccountsTableProps> = ({ accounts, onDelete, onView }) => {
  const { t } = useLanguage();

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 text-sm">
            <th className="py-3 px-4 font-semibold w-24">{t('accounting.table.code')}</th>
            <th className="py-3 px-4 font-semibold">{t('accounting.table.name')}</th>
            <th className="py-3 px-4 font-semibold">{t('accounting.table.type')}</th>
            <th className="py-3 px-4 font-semibold text-right">{t('accounting.table.balance')}</th>
            <th className="py-3 px-4 font-semibold w-24 text-center">{t('common.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((account) => (
            <tr 
              key={account.id} 
              className="border-b border-gray-300 dark:border-gray-600 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors group"
            >
              <td className="py-3 px-4 text-gray-900 dark:text-gray-100 font-mono text-sm">
                {account.code}
              </td>
              <td className="py-3 px-4 text-gray-900 dark:text-gray-100 font-medium">
                {account.name}
                {account.description && <div className="text-xs text-gray-500 dark:text-gray-400 font-normal">{account.description}</div>}
              </td>
              <td className="py-3 px-4">
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getAccountTypeColor(account.type)}`}>
                  {t(getAccountTypeLabel(account.type))}
                </span>
              </td>
              <td className="py-3 px-4 text-right text-gray-900 dark:text-gray-100 font-mono">
                {formatCurrency(account.balance)}
              </td>
              <td className="py-3 px-4 text-center">
                <div className="flex items-center justify-center space-x-1">
                  <button 
                    onClick={() => onView(account)}
                    className="p-1.5 rounded-md text-blue-600 hover:bg-blue-600-500/10 transition-all"
                    title={t('ledger.title')}
                  >
                     <Icon name="document-text" className="w-4 h-4" />
                  </button>
                  <button 
                    onClick={() => onDelete(account.id)}
                    className="p-1.5 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 opacity-0 group-hover:opacity-100 transition-all"
                    title={t('common.delete')}
                  >
                    <Icon name="trash" className="w-4 h-4" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
          {accounts.length === 0 && (
            <tr>
              <td colSpan={5} className="py-8 text-center text-gray-500 dark:text-gray-400">
                {t('accounts.empty')}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};


