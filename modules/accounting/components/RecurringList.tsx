import React from 'react';
import { RecurringTemplate, Account } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { Icon } from '../../../components/Icons';
import { useLanguage } from '../../../context/LanguageContext';

interface RecurringListProps {
  templates: RecurringTemplate[];
  accounts: Account[];
  onProcess: (template: RecurringTemplate) => void;
  onDelete: (id: string) => void;
  onToggle: (id: string, active: boolean) => void;
}

export const RecurringList: React.FC<RecurringListProps> = ({ templates, accounts, onProcess, onDelete, onToggle }) => {
  const { t } = useLanguage();
  const getAccountName = (id: string) => accounts.find(a => a.id === id)?.name || id;

  const isDue = (dateStr: string) => {
    return new Date(dateStr) <= new Date();
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-gray-50 dark:bg-gray-800/50 border-b border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 text-xs uppercase">
            <th className="py-3 px-4">{t('common.description')}</th>
            <th className="py-3 px-4">{t('recurring.form.frequency')}</th>
            <th className="py-3 px-4 text-right">{t('common.amount')}</th>
            <th className="py-3 px-4">{t('accounting.form.debit')} / {t('accounting.form.credit')}</th>
            <th className="py-3 px-4">{t('recurring.form.next_date')}</th>
            <th className="py-3 px-4 text-center">{t('common.status')}</th>
            <th className="py-3 px-4 text-center">{t('common.actions')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-light-border dark:divide-dark-border">
          {templates.map(tpl => (
            <tr key={tpl.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
              <td className="py-3 px-4 text-gray-900 dark:text-gray-100 font-medium">
                {tpl.description}
              </td>
              <td className="py-3 px-4 text-gray-900 dark:text-gray-100 text-sm">
                <span className="px-2 py-1 rounded bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs font-bold">
                  {t(`freq.${tpl.frequency.toLowerCase()}` as any)}
                </span>
              </td>
              <td className="py-3 px-4 text-right font-mono font-bold text-gray-900 dark:text-gray-100">
                {formatCurrency(tpl.amount)}
              </td>
              <td className="py-3 px-4 text-sm text-gray-500 dark:text-gray-400">
                {getAccountName(tpl.debitAccountId)} <br/>
                <span className="opacity-50">{t('common.from').toLowerCase()}</span> {getAccountName(tpl.creditAccountId)}
              </td>
              <td className={`py-3 px-4 text-sm ${isDue(tpl.nextRunDate) ? 'text-red-500 font-bold' : 'text-gray-900 dark:text-gray-100'}`}>
                {new Date(tpl.nextRunDate).toLocaleDateString()}
              </td>
              <td className="py-3 px-4 text-center">
                <button 
                  onClick={() => onToggle(tpl.id, !tpl.active)}
                  className={`w-8 h-4 rounded-full relative transition-colors ${tpl.active ? 'bg-green-500' : 'bg-gray-300 dark:bg-gray-600'}`}
                >
                  <div className={`w-3 h-3 bg-white rounded-full absolute top-0.5 transition-transform ${tpl.active ? 'left-4.5' : 'left-0.5'}`} />
                </button>
              </td>
              <td className="py-3 px-4 text-center">
                <div className="flex items-center justify-center space-x-2">
                  <button
                    onClick={() => onProcess(tpl)}
                    disabled={!isDue(tpl.nextRunDate) || !tpl.active}
                    className="p-1.5 rounded-md text-green-600 hover:bg-green-100 dark:hover:bg-green-900/30 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    title={t('invoices.action.pay')}
                  >
                    <Icon name="arrowRight" className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onDelete(tpl.id)}
                    className="p-1.5 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                    title={t('common.delete')}
                  >
                    <Icon name="trash" className="w-4 h-4" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
          {templates.length === 0 && (
            <tr><td colSpan={7} className="py-8 text-center text-gray-500">{t('recurring.empty')}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
};


