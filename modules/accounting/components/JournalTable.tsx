import React from 'react';
import { Transaction } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { Icon } from '../../../components/Icons';
import { useLanguage } from '../../../context/LanguageContext';
import { BulkSelectionToolbar } from '../../../components/BulkSelectionToolbar';
import { useSelectableIds } from '../../../hooks/useSelectableIds';

interface JournalTableProps {
  transactions: Transaction[];
  onVoid: (id: string) => void;
  onBulkVoid?: (ids: string[]) => void;
  onView?: (transaction: Transaction) => void;
}

export const JournalTable: React.FC<JournalTableProps> = ({ transactions, onVoid, onBulkVoid, onView }) => {
  const { t } = useLanguage();
  const {
    selectedIds: selectedTransactionIds,
    selectedCount,
    clearSelection,
    selectAll,
    toggleSelection,
    isSelected,
    areAllSelected,
  } = useSelectableIds();

  const selectableTransactions = transactions.filter(
    (tx) => tx.status !== 'VOID' && tx.status !== 'VOIDED'
  );

  const handleBulkVoid = () => {
    if (selectedTransactionIds.length === 0) return;

    if (onBulkVoid) {
      onBulkVoid(selectedTransactionIds);
    } else {
      selectedTransactionIds.forEach((id) => onVoid(id));
    }

    clearSelection();
  };

  return (
    <div className="space-y-3">
      <BulkSelectionToolbar
        selectedCount={selectedCount}
        primaryActionLabel={t('common.void_selected')}
        onPrimaryAction={handleBulkVoid}
        secondaryActionLabel={t('common.clear')}
        onSecondaryAction={clearSelection}
        selectedLabel={t('common.selected')}
        showInput={false}
      />

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-light-border dark:border-dark-border text-light-textSec dark:text-dark-textSec text-sm">
            <th className="py-3 px-4 font-semibold w-10 text-center">
              <input
                type="checkbox"
                checked={areAllSelected(selectableTransactions.map((tx) => tx.id))}
                onChange={(event) => selectAll(selectableTransactions.map((tx) => tx.id), event.target.checked)}
                className="h-4 w-4 rounded border-light-border text-[var(--iris)] focus:ring-[var(--iris)]"
                aria-label={t('common.select_all')}
              />
            </th>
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
                className={`border-b border-light-border dark:border-dark-border last:border-0 transition-colors group cursor-pointer ${
                  isVoided ? 'bg-light-bg dark:bg-dark-bg opacity-60' : 'hover:bg-light-bg dark:hover:bg-dark-bg'
                }`}
                onClick={() => onView && onView(tx)}
              >
                <td className="py-3 px-4 text-center" onClick={(event) => event.stopPropagation()}>
                  {!isVoided && !isVoidEntry ? (
                    <input
                      type="checkbox"
                      checked={isSelected(tx.id)}
                      onChange={(event) => toggleSelection(tx.id, event.target.checked)}
                      className="h-4 w-4 rounded border-light-border text-[var(--iris)] focus:ring-[var(--iris)]"
                      aria-label={`Select transaction ${tx.reference || tx.id}`}
                    />
                  ) : (
                    <span className="inline-block h-4 w-4" />
                  )}
                </td>
                <td className="py-3 px-4 text-light-text dark:text-dark-text text-sm whitespace-nowrap">
                  {new Date(tx.date).toLocaleDateString()}
                </td>
                <td className="py-3 px-4 text-light-text dark:text-dark-text">
                  <div className={`font-medium ${isVoided ? 'line-through' : ''}`}>{tx.description}</div>
                  <div className="flex items-center gap-2">
                    {tx.reference && (
                      <div className="text-xs text-light-textSec dark:text-dark-textSec">#{tx.reference}</div>
                    )}
                    {isForeign && (
                      <span className="text-xs bg-[color:var(--amber)]/15 dark:bg-[color:var(--amber)]/30 text-[var(--amber)] dark:text-[var(--amber)] px-1.5 rounded font-mono">
                        {formatCurrency(tx.amount / (tx.exchangeRate || 1), tx.currency)} @ {tx.exchangeRate}
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-3 px-4">
                  <div className="flex items-center text-sm">
                    <span className="font-mono text-light-text dark:text-dark-text bg-light-bg dark:bg-dark-bg px-1 rounded" title={t('accounting.debit')}>
                      {tx.debitAccountName}
                    </span>
                    <Icon name="arrowRight" className="w-4 h-4 mx-2 text-light-textSec" />
                    <span className="font-mono text-light-text dark:text-dark-text bg-light-bg dark:bg-dark-bg px-1 rounded" title={t('accounting.credit')}>
                      {tx.creditAccountName}
                    </span>
                  </div>
                </td>
                <td className={`py-3 px-4 text-right font-bold ${isVoidEntry ? 'text-[var(--coral)]' : 'text-light-text dark:text-dark-text'}`}>
                  {formatCurrency(tx.amount)}
                </td>
                <td className="py-3 px-4 text-center">
                   {isVoided && (
                     <span className="px-2 py-0.5 rounded text-xs font-bold bg-[color:var(--coral)]/15 text-[var(--coral)] dark:bg-[color:var(--coral)]/40 dark:text-[var(--coral)]">
                       VOIDED
                     </span>
                   )}
                   {isVoidEntry && (
                     <span className="px-2 py-0.5 rounded text-xs font-bold bg-light-bg text-light-text dark:bg-dark-bg dark:text-dark-textSec">
                       REFUND
                     </span>
                   )}
                </td>
                <td className="py-3 px-4 text-center">
                  <div className="flex justify-center items-center space-x-2" onClick={(e) => e.stopPropagation()}>
                    <button 
                      onClick={() => onView && onView(tx)}
                      className="p-1.5 rounded-md text-[var(--iris)] hover:bg-[color:var(--iris)]/12 dark:hover:bg-[color:var(--iris)]/20 transition-all"
                      title={t('common.view')}
                    >
                      <Icon name="document-text" className="w-4 h-4" />
                    </button>
                    {!isVoided && !isVoidEntry && (
                      <button 
                        onClick={() => onVoid(tx.id)}
                        className="p-1.5 rounded-md text-[var(--coral)] hover:bg-[color:var(--coral)]/12 dark:hover:bg-[color:var(--coral)]/20 opacity-0 group-hover:opacity-100 transition-all"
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
              <td colSpan={7} className="py-8 text-center text-light-textSec dark:text-dark-textSec">
                {t('journal.empty')}
              </td>
            </tr>
          )}
        </tbody>
        </table>
      </div>
    </div>
  );
};


