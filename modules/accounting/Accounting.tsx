import React, { useState, useMemo } from 'react';
import { AccountsTable } from './components/AccountsTable';
import { JournalTable } from './components/JournalTable';
import { AccountLedger } from './components/AccountLedger';
import { TransactionForm } from './components/TransactionForm';
import { AccountForm } from './components/AccountForm';
import { RecurringForm } from './components/RecurringForm';
import { RecurringList } from './components/RecurringList';
import { OpeningBalancesForm } from './components/OpeningBalancesForm';
import { TransactionDetailModal } from '../../components/TransactionDetailModal';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Account, Transaction, RecurringTemplate } from '../../types';
import { useNotification } from '../../context/NotificationContext';
import { FinancialAnalytics } from '../../components/FinancialAnalytics';
import { Select } from '../../components/primitives';
import { Icon } from '../../components/Icons';
import { Dialog } from '../../components/primitives/Dialog';
import { formatISODate, monthKey, todayISO } from '../../utils/dates';

type View = 'accounts' | 'journal' | 'opening' | 'recurring' | 'analytics';
type ModalType = 'transaction' | 'account' | 'recurring' | 'detail' | null;

export const Accounting: React.FC = () => {
  const { t } = useLanguage();
  const {
    accounts, transactions, settings, recurringTemplates, projects,
    addTransaction, voidTransaction, isPeriodClosed, addAccount, deleteAccount,
    addRecurringTemplate, updateRecurringTemplate, deleteRecurringTemplate, processRecurring,
    postOpeningBalances, openingBalances,
  } = useAccounting();
  const { notify } = useNotification();

  const [view, setView] = useState<View>('accounts');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalType, setModalType] = useState<ModalType>(null);
  const [confirmDialog, setConfirmDialog] = useState<{ open: boolean; title: string; description: string; confirmLabel: string; action: (() => void) | null }>({ open: false, title: '', description: '', confirmLabel: '', action: null });
  const openConfirm = (title: string, description: string, confirmLabel: string, action: () => void) => setConfirmDialog({ open: true, title, description, confirmLabel, action });
  const handleConfirm = () => { confirmDialog.action?.(); setConfirmDialog({ open: false, title: '', description: '', confirmLabel: '', action: null }); };
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('');

  const filteredAccounts = useMemo(() => {
    return accounts.filter(acc =>
      acc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      acc.code.includes(searchQuery)
    );
  }, [accounts, searchQuery]);

  const filteredTransactions = useMemo(() => {
    return transactions.filter(tx => {
      const matchesSearch =
        tx.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        tx.reference?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStart   = startDate ? tx.date >= startDate : true;
      const matchesEnd     = endDate   ? tx.date <= endDate   : true;
      const matchesProject = selectedProjectId ? tx.projectId === selectedProjectId : true;
      return matchesSearch && matchesStart && matchesEnd && matchesProject;
    }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [transactions, searchQuery, startDate, endDate, selectedProjectId]);

  const handleSaveTransaction = (data: any) => {
    try {
      addTransaction(data);
      notify(t('accounting.msg.tx_created'), 'success');
      setModalType(null);
      setView('journal');
    } catch (e: any) { notify(e.message, 'error'); }
  };

  const handleSaveAccount = (data: any) => {
    try {
      addAccount(data);
      notify(t('accounting.msg.account_added'), 'success');
      setModalType(null);
    } catch (e: any) { notify(e.message, 'error'); }
  };

  const handleSaveRecurring = (data: any) => {
    addRecurringTemplate(data);
    notify(t('accounting.msg.template_created'), 'success');
    setModalType(null);
  };

  const handleProcessRecurring = (template: RecurringTemplate) => {
    openConfirm(
      t('accounting.recurring'),
      t('accounting.confirm.recurring', { name: template.description, date: formatISODate(template.nextRunDate) }),
      t('common.confirm'),
      () => {
        try {
          processRecurring(template);
          notify(t('accounting.msg.recurring_posted'), 'success');
        } catch (e: any) { notify(e.message, 'error'); }
      }
    );
  };

  const handleDeleteAccount = (id: string) => {
    const success = deleteAccount(id);
    if (!success) notify(t('accounting.error.account_in_use'), 'error');
    else notify(t('accounting.msg.account_deleted'), 'success');
  };

  /**
   * Что произойдёт при аннулировании, говорится заранее: в закрытом периоде
   * будет исправительная проводка текущей датой, а проводка другого месяца
   * пропадёт из отчётов своего периода.
   */
  const voidDescription = (tx: Transaction | undefined): string => {
    if (!tx) return t('accounting.void_confirm');
    const today = todayISO();
    if (isPeriodClosed(tx.date)) {
      return t('accounting.void_confirm_closed', {
        date: formatISODate(tx.date),
        lock: formatISODate(settings.lockDate),
        today: formatISODate(today),
      });
    }
    if (monthKey(tx.date) !== monthKey(today)) {
      return t('accounting.void_confirm_other_period', { date: formatISODate(tx.date) });
    }
    return t('accounting.void_confirm');
  };

  const handleVoidTransaction = (id: string) => {
    const tx = transactions.find(item => item.id === id);
    const closed = tx ? isPeriodClosed(tx.date) : false;
    openConfirm(
      t('accounting.void'),
      voidDescription(tx),
      t('accounting.void'),
      () => {
        try {
          voidTransaction(id);
          notify(t(closed ? 'accounting.msg.storno_posted' : 'accounting.msg.voided'), 'warning');
        } catch (e: any) { notify(e.message, 'error'); }
      }
    );
  };

  const handleBulkVoidTransactions = (ids: string[]) => {
    if (ids.length === 0) return;
    openConfirm(
      t('accounting.void'),
      t('accounting.void_confirm'),
      t('accounting.void'),
      () => {
        let successCount = 0;
        ids.forEach((id) => { try { voidTransaction(id); successCount++; } catch {} });
        if (successCount > 0) notify(t('accounting.msg.bulk_voided', { count: successCount }), 'warning');
        else notify(t('accounting.msg.none_voided'), 'error');
      }
    );
  };

  const handleViewTransaction = (tx: Transaction) => {
    setSelectedTransaction(tx);
    setModalType('detail');
  };

  const getModalTitle = () => {
    if (modalType === 'transaction') return t('accounting.new_tx');
    if (modalType === 'account')     return t('accounting.new_account');
    if (modalType === 'recurring')   return t('accounting.new_template');
    return '';
  };

  const viewTabs: { key: View; label: string; accent: string }[] = [
    { key: 'accounts',  label: t('accounting.accounts'),  accent: 'var(--iris)'  },
    { key: 'journal',   label: t('accounting.journal'),   accent: 'var(--iris)'  },
    { key: 'opening',   label: t('accounting.opening'),   accent: 'var(--amber)' },
    { key: 'recurring', label: t('accounting.recurring'), accent: 'var(--amber)' },
    { key: 'analytics', label: t('analytics'),            accent: 'var(--mint)'  },
  ];

  const createButtonLabel = () => {
    if (view === 'accounts')  return t('accounting.new_account');
    if (view === 'recurring') return t('accounting.new_template');
    if (view === 'journal')   return t('accounting.new_tx');
    return null;
  };

  const handleCreate = () => {
    if (view === 'accounts')  setModalType('account');
    else if (view === 'recurring') setModalType('recurring');
    else if (view === 'journal')   setModalType('transaction');
  };

  const showCreate = view !== 'analytics' && view !== 'opening';

  const handlePostOpening = (date: string, lines: Parameters<typeof postOpeningBalances>[1], replace: boolean) => {
    try {
      const result = postOpeningBalances(date, lines, { replace });
      notify(
        result.removed > 0
          ? t('opening.msg.reposted', { count: result.posted, removed: result.removed })
          : t('opening.msg.posted', { count: result.posted }),
        'success'
      );
      setView('journal');
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  return (
    <>
      <div className="p-4 md:p-6 space-y-6">
        {/* Заголовок */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[var(--text-1)]">{t('nav.accounting')}</h1>
            <p className="mt-1 text-sm text-[var(--text-2)]">
              {view === 'accounts'  ? t('accounting.accounts_subtitle')  || 'План счетов и остатки' :
               view === 'journal'   ? t('accounting.journal_subtitle')   || 'Все проводки и операции' :
               view === 'opening'   ? t('accounting.opening_subtitle')   || 'Остатки из прежней программы на дату начала учёта' :
               view === 'recurring' ? t('accounting.recurring_subtitle') || 'Повторяющиеся операции' :
               t('accounting.analytics_subtitle') || 'Финансовая аналитика'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {showCreate && (
              <button
                onClick={handleCreate}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[var(--iris)] hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors shadow-sm"
              >
                <Icon name="plus" className="w-4 h-4" />
                <span className="hidden sm:inline">{createButtonLabel()}</span>
              </button>
            )}
          </div>
        </div>

        {/* Вкладки */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex border-b border-[var(--border-hair)]">
            {viewTabs.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => { setView(key); setSelectedAccount(null); setSearchQuery(''); }}
                className={`px-5 py-2 text-sm font-semibold border-b-2 transition-colors ${
                  view === key
                    ? 'border-[var(--iris)] text-[var(--iris)]'
                    : 'border-transparent text-[var(--text-2)] hover:text-[var(--text-1)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Поиск (не для аналитики) */}
          {view !== 'analytics' && view !== 'opening' && (
            <div className="relative sm:ml-auto">
              <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-3)]" />
              <input
                type="text"
                placeholder={t('common.search')}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-9 pr-3 py-2 rounded-lg border border-[var(--border-hair)] bg-[var(--bg-canvas)] text-sm text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--iris)] transition-colors w-full sm:w-60"
              />
            </div>
          )}
        </div>

        {/* Фильтры журнала */}
        {view === 'journal' && (
          <div className="flex flex-wrap items-center gap-3">
            <Select
              value={selectedProjectId || '__all'}
              onValueChange={(v) => setSelectedProjectId(v === '__all' ? '' : v)}
              options={[
                { value: '__all', label: t('accounting.filter.project') },
                ...projects.map(p => ({ value: p.id, label: p.code })),
              ]}
              triggerClassName="w-40"
            />
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="bg-[var(--bg-surface)] text-[var(--text-1)] text-sm px-3 py-2 outline-none border border-[var(--border-hair)] rounded-lg focus:border-[var(--iris)] transition-colors"
            />
            <span className="text-[var(--text-3)]">–</span>
            <input
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className="bg-[var(--bg-surface)] text-[var(--text-1)] text-sm px-3 py-2 outline-none border border-[var(--border-hair)] rounded-lg focus:border-[var(--iris)] transition-colors"
            />
            {(startDate || endDate) && (
              <button
                onClick={() => { setStartDate(''); setEndDate(''); }}
                className="p-1.5 text-[var(--coral)] hover:bg-[color:rgba(255,75,75,0.08)] rounded-lg transition-colors"
              >
                <Icon name="close" className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Контент */}
        <div>
          {view === 'accounts' && selectedAccount && (
            <AccountLedger
              account={selectedAccount}
              transactions={transactions}
              onBack={() => setSelectedAccount(null)}
            />
          )}
          {view === 'accounts' && !selectedAccount && (
            <AccountsTable
              accounts={filteredAccounts}
              onDelete={handleDeleteAccount}
              onView={setSelectedAccount}
            />
          )}
          {view === 'journal' && (
            <JournalTable
              transactions={filteredTransactions}
              onVoid={handleVoidTransaction}
              onBulkVoid={handleBulkVoidTransactions}
              onView={handleViewTransaction}
            />
          )}
          {view === 'opening' && (
            <OpeningBalancesForm
              key={openingBalances?.date ?? 'new'}
              accounts={accounts}
              existing={openingBalances}
              onPost={handlePostOpening}
            />
          )}
          {view === 'recurring' && (
            <RecurringList
              templates={recurringTemplates}
              accounts={accounts}
              onProcess={handleProcessRecurring}
              onDelete={deleteRecurringTemplate}
              onToggle={(id, active) => updateRecurringTemplate(id, { active })}
            />
          )}
          {view === 'analytics' && <FinancialAnalytics />}
        </div>
      </div>

      {/* Детальный просмотр транзакции */}
      <TransactionDetailModal
        isOpen={modalType === 'detail'}
        onClose={() => setModalType(null)}
        transaction={selectedTransaction}
        accounts={accounts}
        companyName={settings.companyName || 'My Company'}
      />

      {/* Диалог подтверждения */}
      <Dialog
        open={confirmDialog.open}
        onOpenChange={(open) => !open && setConfirmDialog({ open: false, title: '', description: '', confirmLabel: '', action: null })}
        title={confirmDialog.title}
        description={confirmDialog.description}
      >
        <div className="flex justify-end gap-3 mt-2">
          <button
            onClick={() => setConfirmDialog({ open: false, title: '', description: '', confirmLabel: '', action: null })}
            className="px-4 py-2 rounded-lg text-sm font-medium text-[var(--text-2)] hover:bg-[var(--bg-sunken)] transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleConfirm}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-[var(--coral,#e53935)] text-white hover:opacity-90 transition-opacity"
          >
            {confirmDialog.confirmLabel}
          </button>
        </div>
      </Dialog>

      {/* Модальные окна создания */}
      {modalType && modalType !== 'detail' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="bg-[var(--bg-surface)] rounded-xl shadow-xl p-6 min-w-[340px] max-w-[90vw]">
            <div className="font-semibold mb-4">{getModalTitle()}</div>
            {modalType === 'transaction' && (
              <TransactionForm
                accounts={accounts}
                onSave={handleSaveTransaction}
                onCancel={() => setModalType(null)}
              />
            )}
            {modalType === 'account' && (
              <AccountForm
                onSave={handleSaveAccount}
                onCancel={() => setModalType(null)}
              />
            )}
            {modalType === 'recurring' && (
              <RecurringForm
                accounts={accounts}
                onSave={handleSaveRecurring}
                onCancel={() => setModalType(null)}
              />
            )}
          </div>
        </div>
      )}
    </>
  );
};
