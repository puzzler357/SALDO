
import React, { useState, useMemo } from 'react';
import { AppShell } from '../../components/layout/AppShell';
import { NavRail } from '../../components/layout/NavRail';
import { HeaderRail } from '../../components/layout/HeaderRail';
import { TasksDock } from '../../components/layout/TasksDock';
import { EntityList } from '../../components/layout/EntityList';
import { DetailCanvas } from '../../components/layout/DetailCanvas';
import { InspectorPanel } from '../../components/layout/InspectorPanel';
import { AccountsTable } from './components/AccountsTable';
import { JournalTable } from './components/JournalTable';
import { AccountLedger } from './components/AccountLedger';
import { TransactionForm } from './components/TransactionForm';
import { AccountForm } from './components/AccountForm';
import { RecurringForm } from './components/RecurringForm';
import { RecurringList } from './components/RecurringList';
import { TransactionDetailModal } from '../../components/TransactionDetailModal';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Account, Transaction, RecurringTemplate } from '../../types';
import { useNotification } from '../../context/NotificationContext';
import { FinancialAnalytics } from '../../components/FinancialAnalytics';
import { ExportManager } from '../../components/ExportManager';
import { ExportColumn } from '../../utils/export';
import { Select } from '../../components/primitives';
import { Icon } from '../../components/Icons';

type View = 'accounts' | 'journal' | 'recurring' | 'analytics';
type ModalType = 'transaction' | 'account' | 'recurring' | 'detail' | null;


export const Accounting: React.FC = () => {
  const { t } = useLanguage();
  const {
    accounts, transactions, settings, recurringTemplates, projects,
    addTransaction, voidTransaction, addAccount, deleteAccount,
    addRecurringTemplate, updateRecurringTemplate, deleteRecurringTemplate, processRecurring
  } = useAccounting();
  const { notify } = useNotification();

  // Workspace state
  const [view, setView] = useState<View>('accounts');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalType, setModalType] = useState<ModalType>(null);
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('');

  // Фильтрация
  const filteredAccounts = useMemo(() => {
    return accounts.filter(acc =>
      acc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      acc.code.includes(searchQuery)
    );
  }, [accounts, searchQuery]);

  const filteredTransactions = useMemo(() => {
    return transactions.filter(tx => {
      const matchesSearch = tx.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        tx.reference?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStart = startDate ? tx.date >= startDate : true;
      const matchesEnd = endDate ? tx.date <= endDate : true;
      const matchesProject = selectedProjectId ? tx.projectId === selectedProjectId : true;
      return matchesSearch && matchesStart && matchesEnd && matchesProject;
    }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [transactions, searchQuery, startDate, endDate, selectedProjectId]);

  // Обработчики
  const handleSaveTransaction = (data: any) => {
    try {
      addTransaction(data);
      notify('Транзакция создана', 'success');
      setModalType(null);
      setView('journal');
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };
  const handleSaveAccount = (data: any) => {
    try {
      addAccount(data);
      notify('Счёт добавлен', 'success');
      setModalType(null);
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };
  const handleSaveRecurring = (data: any) => {
    addRecurringTemplate(data);
    notify('Шаблон создан', 'success');
    setModalType(null);
  };
  const handleProcessRecurring = (template: RecurringTemplate) => {
    if (confirm(t('common.confirm'))) {
      processRecurring(template);
      notify('Проведена регулярная операция', 'success');
    }
  };
  const handleDeleteAccount = (id: string) => {
    const success = deleteAccount(id);
    if (!success) {
      notify('Нельзя удалить счёт с историей или балансом', 'error');
    } else {
      notify('Счёт удалён', 'success');
    }
  };
  const handleVoidTransaction = (id: string) => {
    if (confirm(t('accounting.void_confirm'))) {
      try {
        voidTransaction(id);
        notify('Проводка аннулирована', 'warning');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    }
  };
  const handleBulkVoidTransactions = (ids: string[]) => {
    if (ids.length === 0) return;
    if (!confirm(t('accounting.void_confirm'))) return;
    let successCount = 0;
    ids.forEach((id) => {
      try {
        voidTransaction(id);
        successCount += 1;
      } catch {}
    });
    if (successCount > 0) {
      notify(`Аннулировано: ${successCount}`, 'warning');
    } else {
      notify('Ни одна проводка не аннулирована', 'error');
    }
  };
  const handleViewTransaction = (tx: Transaction) => {
    setSelectedTransaction(tx);
    setModalType('detail');
    setInspectorOpen(true);
  };
  const getModalTitle = () => {
    if (modalType === 'transaction') return t('accounting.new_tx');
    if (modalType === 'account') return t('accounting.new_account');
    if (modalType === 'recurring') return t('accounting.new_template');
    return '';
  };

  // Workspace layout
  return (
    <AppShell
      navRail={<NavRail isOpen={true} setIsOpen={() => {}} currentPage="/accounting" onNavigate={() => {}} onOpenHelp={() => {}} />}
      headerRail={<HeaderRail currentPath="/accounting" onOpenNav={() => {}} onOpenCopilot={() => {}} isCopilotOpen={false} />}
      tasksDock={<TasksDock />}
    >
      <div className="flex h-full">
        {/* EntityList слева */}
        <EntityList
          title={
            view === 'accounts' ? t('accounting.accounts') :
            view === 'journal' ? t('accounting.journal') :
            view === 'recurring' ? t('accounting.recurring') :
            t('analytics')
          }
          count={
            view === 'accounts' ? filteredAccounts.length :
            view === 'journal' ? filteredTransactions.length :
            view === 'recurring' ? recurringTemplates.length :
            0
          }
          onCreate={() => {
            if (view === 'accounts') setModalType('account');
            else if (view === 'recurring') setModalType('recurring');
            else setModalType('transaction');
          }}
          searchQuery={searchQuery}
          onSearch={setSearchQuery}
          filters={view === 'journal' && (
            <div className="flex flex-col gap-2">
              <Select
                value={selectedProjectId || '__all'}
                onValueChange={(value) => setSelectedProjectId(value === '__all' ? '' : value)}
                options={[
                  { value: '__all', label: t('accounting.filter.project') },
                  ...projects.map((p) => ({ value: p.id, label: p.code })),
                ]}
                triggerClassName="w-32"
              />
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={startDate}
                  onChange={e => setStartDate(e.target.value)}
                  className="bg-transparent text-sm px-2 py-1 outline-none border rounded"
                />
                <span>-</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={e => setEndDate(e.target.value)}
                  className="bg-transparent text-sm px-2 py-1 outline-none border rounded"
                />
                {(startDate || endDate) && (
                  <button onClick={() => { setStartDate(''); setEndDate(''); }} className="p-1 text-[var(--coral)]">
                    <Icon name="close" className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}
        >
          {/* Список элементов */}
          {view === 'accounts' && filteredAccounts.map(acc => (
            <div key={acc.id} className="px-4 py-2 hover:bg-[var(--bg-sunken)] cursor-pointer rounded"
              onClick={() => setSelectedAccount(acc)}>
              <span className="font-medium">{acc.name}</span>
              <span className="ml-2 text-xs text-[var(--text-3)]">{acc.code}</span>
            </div>
          ))}
          {view === 'journal' && filteredTransactions.map(tx => (
            <div key={tx.id} className="px-4 py-2 hover:bg-[var(--bg-sunken)] cursor-pointer rounded"
              onClick={() => handleViewTransaction(tx)}>
              <span className="font-medium">{tx.description}</span>
              <span className="ml-2 text-xs text-[var(--text-3)]">{tx.date}</span>
            </div>
          ))}
          {view === 'recurring' && recurringTemplates.map(tpl => (
            <div key={tpl.id} className="px-4 py-2 hover:bg-[var(--bg-sunken)] cursor-pointer rounded">
              <span className="font-medium">{tpl.description}</span>
            </div>
          ))}
        </EntityList>

        {/* DetailCanvas центр */}
        <DetailCanvas
          breadcrumb={<div className="text-xs text-[var(--text-2)]">{t('nav.accounting')}</div>}
          toolbar={
            <div className="flex gap-2">
              <button className="px-3 py-1 rounded bg-[var(--iris)] text-white text-xs" onClick={() => setView('accounts')}>{t('accounting.accounts')}</button>
              <button className="px-3 py-1 rounded bg-[var(--iris)] text-white text-xs" onClick={() => setView('journal')}>{t('accounting.journal')}</button>
              <button className="px-3 py-1 rounded bg-[var(--amber)] text-white text-xs" onClick={() => setView('recurring')}>{t('accounting.recurring')}</button>
              <button className="px-3 py-1 rounded bg-[var(--mint)] text-white text-xs" onClick={() => setView('analytics')}>{t('analytics')}</button>
            </div>
          }
        >
          {/* Контент по центру */}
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
          {view === 'recurring' && (
            <RecurringList
              templates={recurringTemplates}
              accounts={accounts}
              onProcess={handleProcessRecurring}
              onDelete={deleteRecurringTemplate}
              onToggle={(id, active) => updateRecurringTemplate(id, { active })}
            />
          )}
          {view === 'analytics' && (
            <FinancialAnalytics />
          )}
        </DetailCanvas>

        {/* InspectorPanel справа (xl+) */}
        <InspectorPanel open={inspectorOpen} onClose={() => setInspectorOpen(false)}>
          {selectedTransaction && (
            <div>
              <div className="font-semibold mb-2">{t('accounting.journal')}</div>
              <div className="mb-2">{selectedTransaction.description}</div>
              <div className="text-xs text-[var(--text-3)]">{selectedTransaction.date}</div>
              {/* Здесь можно добавить детали, вложения, историю, CoPilotCard */}
            </div>
          )}
        </InspectorPanel>
      </div>

      {/* Sheet для создания/редактирования */}
      <TransactionDetailModal
        isOpen={modalType === 'detail'}
        onClose={() => setModalType(null)}
        transaction={selectedTransaction}
        accounts={accounts}
        companyName={settings.companyName || 'My Company'}
      />
      {/* Sheet для создания сущностей */}
      {/* Можно вынести в отдельный компонент */}
      {modalType && modalType !== 'detail' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
          <div className="bg-white dark:bg-[var(--bg-surface)] rounded-xl shadow-xl p-6 min-w-[340px] max-w-[90vw]">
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
    </AppShell>
  );
};


