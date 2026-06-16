import React from 'react';
import { Account } from '../../../types';
import { formatCurrency, getAccountTypeColor, getAccountTypeLabel } from '../../../utils/formatters';
import { Icon } from '../../../components/Icons';
import { useLanguage } from '../../../context/LanguageContext';
import { BatchActionsBar } from '../../../components/BatchOperations';
import { useSelectableIds } from '../../../hooks/useSelectableIds';

interface AccountsTableProps {
  accounts: Account[];
  onDelete: (id: string) => void;
  onView: (account: Account) => void;
}

export const AccountsTable: React.FC<AccountsTableProps> = ({ accounts, onDelete, onView }) => {
  const { t } = useLanguage();
  const {
    selectedIds: selectedAccountIds,
    selectedCount,
    clearSelection,
    selectAll,
    toggleSelection,
    areAllSelected,
    isSelected,
  } = useSelectableIds();

  const handleBulkDelete = () => {
    if (selectedAccountIds.length === 0) return;
    if (!confirm(t('common.delete_confirm'))) return;

    selectedAccountIds.forEach((id) => onDelete(id));
    clearSelection();
  };

  return (
    <div className="space-y-3">
      <BatchActionsBar
        selectedCount={selectedCount}
        onDeselectAll={clearSelection}
        onDelete={handleBulkDelete}
        selectedCountLabel={t('common.selected').toLowerCase()}
        deleteLabel={t('common.delete_selected')}
        deselectLabel={t('common.clear')}
      />

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-[var(--border-hair)] text-[var(--text-2)] text-sm">
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] w-10 text-center">
              <input
                type="checkbox"
                checked={areAllSelected(accounts.map((account) => account.id))}
                onChange={(event) => selectAll(accounts.map((account) => account.id), event.target.checked)}
                className="h-4 w-4 rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
                aria-label={t('common.select_all')}
              />
            </th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] w-24">{t('accounting.table.code')}</th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('accounting.table.name')}</th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('accounting.table.type')}</th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('accounting.table.balance')}</th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] w-24 text-center">{t('common.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((account) => (
            <tr 
              key={account.id} 
              className="border-b border-[var(--border-hair)] last:border-0 hover:bg-[var(--bg-sunken)] transition-colors group"
            >
              <td className="py-3 px-4 text-center">
                <input
                  type="checkbox"
                  checked={isSelected(account.id)}
                  onChange={(event) => toggleSelection(account.id, event.target.checked)}
                  className="h-4 w-4 rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
                  aria-label={`Select account ${account.code}`}
                />
              </td>
              <td className="py-3 px-4 text-[var(--text-1)] font-mono text-sm">
                {account.code}
              </td>
              <td className="py-3 px-4 text-[var(--text-1)] font-medium">
                {account.name}
                {account.description && <div className="text-xs text-[var(--text-2)] font-normal">{account.description}</div>}
              </td>
              <td className="py-3 px-4">
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getAccountTypeColor(account.type)}`}>
                  {t(getAccountTypeLabel(account.type))}
                </span>
              </td>
              <td className="py-3 px-4 text-right text-[var(--text-1)] font-mono">
                {formatCurrency(account.balance)}
              </td>
              <td className="py-3 px-4 text-center">
                <div className="flex items-center justify-center space-x-1">
                  <button 
                    onClick={() => onView(account)}
                    className="p-1.5 rounded-md text-[var(--iris)] hover:bg-[color:var(--iris)]/10 transition-all"
                    title={t('ledger.title')}
                  >
                     <Icon name="document-text" className="w-4 h-4" />
                  </button>
                  <button 
                    onClick={() => onDelete(account.id)}
                    className="p-1.5 rounded-md text-[var(--coral)] hover:bg-[color:var(--coral)]/12 dark:hover:bg-[color:var(--coral)]/20 opacity-0 group-hover:opacity-100 transition-all"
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
              <td colSpan={6} className="py-8 text-center text-[var(--text-2)]">
                {t('accounts.empty')}
              </td>
            </tr>
          )}
        </tbody>
        </table>
      </div>
    </div>
  );
};


