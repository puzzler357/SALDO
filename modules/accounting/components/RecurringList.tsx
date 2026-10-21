import React from 'react';
import { RecurringTemplate, Account } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { Icon } from '../../../components/Icons';
import { useLanguage } from '../../../context/LanguageContext';
import { BulkSelectionToolbar } from '../../../components/BulkSelectionToolbar';
import { useSelectableIds } from '../../../hooks/useSelectableIds';
import { formatISODate, todayISO } from '../../../utils/dates';

interface RecurringListProps {
  templates: RecurringTemplate[];
  accounts: Account[];
  onProcess: (template: RecurringTemplate) => void;
  onDelete: (id: string) => void;
  onToggle: (id: string, active: boolean) => void;
}

export const RecurringList: React.FC<RecurringListProps> = ({ templates, accounts, onProcess, onDelete, onToggle }) => {
  const { t } = useLanguage();
  const {
    selectedIds: selectedTemplateIds,
    selectedCount,
    clearSelection,
    selectAll,
    toggleSelection,
    isSelected,
    areAllSelected,
  } = useSelectableIds();
  const getAccountName = (id: string) => accounts.find(a => a.id === id)?.name || id;

  // Сравнение календарных дат: `new Date('2027-01-01')` — полночь по Гринвичу,
  // и в UTC+5 шаблон на 1 января становился «к исполнению» только в 05:00.
  const isDue = (dateStr: string) => dateStr <= todayISO();

  const handleBulkDelete = () => {
    if (selectedTemplateIds.length === 0) return;

    if (!confirm(t('common.delete_confirm'))) return;

    selectedTemplateIds.forEach((id) => onDelete(id));
    clearSelection();
  };

  return (
    <div className="space-y-3">
      <BulkSelectionToolbar
        selectedCount={selectedCount}
        primaryActionLabel={t('common.delete_selected')}
        onPrimaryAction={handleBulkDelete}
        secondaryActionLabel={t('common.clear')}
        onSecondaryAction={clearSelection}
        selectedLabel={t('common.selected')}
        showInput={false}
      />

      <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-[var(--bg-sunken)] border-b border-[var(--border-hair)] text-[var(--text-2)] text-xs uppercase">
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] w-10 text-center">
              <input
                type="checkbox"
                checked={areAllSelected(templates.map((template) => template.id))}
                onChange={(event) => selectAll(templates.map((template) => template.id), event.target.checked)}
                className="h-4 w-4 rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
                aria-label={t('common.select_all')}
              />
            </th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('common.description')}</th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('recurring.form.frequency')}</th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('common.amount')}</th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('accounting.form.debit')} / {t('accounting.form.credit')}</th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('recurring.form.next_date')}</th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-center">{t('common.status')}</th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-center">{t('common.actions')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-hair)]">
          {templates.map(tpl => (
            <tr key={tpl.id} className="hover:bg-[var(--bg-sunken)] transition-colors">
              <td className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-center">
                <input
                  type="checkbox"
                  checked={isSelected(tpl.id)}
                  onChange={(event) => toggleSelection(tpl.id, event.target.checked)}
                  className="h-4 w-4 rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
                  aria-label={`${t('common.select')}: ${tpl.description}`}
                />
              </td>
              <td className="py-3 px-4 text-[var(--text-1)] font-medium">
                {tpl.description}
              </td>
              <td className="py-3 px-4 text-[var(--text-1)] text-sm">
                <span className="px-2 py-1 rounded bg-[color:var(--iris)]/12 text-[var(--iris)] text-xs font-bold">
                  {t(`freq.${tpl.frequency.toLowerCase()}` as any)}
                </span>
              </td>
              <td className="py-3 px-4 text-right font-mono font-bold text-[var(--text-1)]">
                {formatCurrency(tpl.amount)}
              </td>
              <td className="py-3 px-4 text-sm text-[var(--text-2)]">
                {getAccountName(tpl.debitAccountId)} <br/>
                <span className="opacity-50">{t('common.from').toLowerCase()}</span> {getAccountName(tpl.creditAccountId)}
              </td>
              <td className={`py-3 px-4 text-sm ${isDue(tpl.nextRunDate) ? 'text-[var(--coral)] font-bold' : 'text-[var(--text-1)]'}`}>
                {formatISODate(tpl.nextRunDate)}
              </td>
              <td className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-center">
                <button 
                  onClick={() => onToggle(tpl.id, !tpl.active)}
                  className={`w-8 h-4 rounded-full relative transition-colors ${tpl.active ? 'bg-[color:var(--mint)]' : 'bg-[var(--border-hair)]'}`}
                >
                  <div className={`w-3 h-3 bg-white rounded-full absolute top-0.5 transition-transform ${tpl.active ? 'left-4.5' : 'left-0.5'}`} />
                </button>
              </td>
              <td className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-center">
                <div className="flex items-center justify-center space-x-2">
                  <button
                    onClick={() => onProcess(tpl)}
                    disabled={!isDue(tpl.nextRunDate) || !tpl.active}
                    className="p-1.5 rounded-md text-[var(--mint)] hover:bg-[color:var(--mint)]/15 dark:hover:bg-[color:var(--mint)]/30 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    title={t('invoices.action.pay')}
                  >
                    <Icon name="arrowRight" className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onDelete(tpl.id)}
                    className="p-1.5 rounded-md text-[var(--coral)] hover:bg-[color:var(--coral)]/12 dark:hover:bg-[color:var(--coral)]/20 transition-colors"
                    title={t('common.delete')}
                  >
                    <Icon name="trash" className="w-4 h-4" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
          {templates.length === 0 && (
            <tr><td colSpan={8} className="py-8 text-center text-[var(--text-2)]">{t('recurring.empty')}</td></tr>
          )}
        </tbody>
      </table>
      </div>
    </div>
  );
};


