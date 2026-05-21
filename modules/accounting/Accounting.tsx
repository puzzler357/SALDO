import React, { useState, useMemo } from 'react';
import { Icon } from '../../components/Icons';
import { AccountsTable } from './components/AccountsTable';
import { JournalTable } from './components/JournalTable';
import { AccountLedger } from './components/AccountLedger';
import { Modal } from '../../components/Modal';
import { TransactionForm } from './components/TransactionForm';
import { AccountForm } from './components/AccountForm';
import { RecurringForm } from './components/RecurringForm';
import { RecurringList } from './components/RecurringList';
import { TransactionDetailModal } from '../../components/TransactionDetailModal';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Account, Transaction, RecurringTemplate } from '../../types';
import { useNotification } from '../../context/NotificationContext';
import { usePagination } from '../../hooks/usePagination';
import { Pagination } from '../../components/Pagination';
import { FinancialAnalytics } from '../../components/FinancialAnalytics';
import { ExportManager } from '../../components/ExportManager';
import { ExportColumn } from '../../utils/export';

type Tab = 'accounts' | 'journal' | 'recurring' | 'analytics';
type ModalType = 'transaction' | 'account' | 'recurring' | 'detail' | null;

export const Accounting: React.FC = () => {
  const { t } = useLanguage();
  const { 
    accounts, transactions, settings, recurringTemplates, projects,
    addTransaction, voidTransaction, addAccount, deleteAccount,
    addRecurringTemplate, updateRecurringTemplate, deleteRecurringTemplate, processRecurring
  } = useAccounting();
  const { notify } = useNotification();
  
  const [activeTab, setActiveTab] = useState<Tab>('accounts');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalType, setModalType] = useState<ModalType>(null);
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  
  // Filters
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('');

  // Optimized Filter Logic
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

  // Pagination Hooks
  const accountPagination = usePagination(filteredAccounts, 25);
  const journalPagination = usePagination(filteredTransactions, 25);

  // Export columns definitions
  const accountsExportColumns: ExportColumn[] = useMemo(() => [
    { key: 'code', header: t('accounting.code'), width: 100 },
    { key: 'name', header: t('accounting.account_name'), width: 250 },
    { key: 'type', header: t('common.type'), width: 120 },
    { key: 'balance', header: t('accounting.balance'), width: 150, format: 'currency' as const },
    { key: 'currency', header: t('settings.currency'), width: 80 },
  ], [t]);

  const transactionsExportColumns: ExportColumn[] = useMemo(() => {
    return [
      { key: 'date', header: t('common.date'), width: 110, format: 'date' as const },
      { key: 'reference', header: t('accounting.reference'), width: 120 },
      { key: 'description', header: t('common.description'), width: 250 },
      { key: 'debitAccount', header: t('accounting.debit_account'), width: 180 },
      { key: 'creditAccount', header: t('accounting.credit_account'), width: 180 },
      { key: 'amount', header: t('common.amount'), width: 130, format: 'currency' as const },
      { key: 'status', header: t('common.status'), width: 100 },
    ];
  }, [t]);

  const exportData = useMemo(() => {
    if (activeTab === 'accounts') {
      return filteredAccounts;
    } else if (activeTab === 'journal') {
      return filteredTransactions.map((tx) => {
        const debitAcc = accounts.find((a) => a.id === tx.debitAccountId);
        const creditAcc = accounts.find((a) => a.id === tx.creditAccountId);
        return {
          date: tx.date,
          reference: tx.reference || '-',
          description: tx.description,
          debitAccount: debitAcc?.name || tx.debitAccountId,
          creditAccount: creditAcc?.name || tx.creditAccountId,
          amount: tx.amount,
          status: (tx.status === 'VOID' || tx.status === 'VOIDED') ? 'VOIDED' : 'ACTIVE',
        };
      });
    }
    return [];
  }, [activeTab, filteredAccounts, filteredTransactions, accounts]);

  const exportColumns = activeTab === 'accounts' ? accountsExportColumns : transactionsExportColumns;


  // Handlers
  const handleSaveTransaction = (data: any) => {
    try {
      addTransaction(data);
      notify('Transaction created', 'success');
      setModalType(null);
      setActiveTab('journal');
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleSaveAccount = (data: any) => {
    try {
      addAccount(data);
      notify('Account added', 'success');
      setModalType(null);
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleSaveRecurring = (data: any) => {
    addRecurringTemplate(data);
    notify('Template created', 'success');
    setModalType(null);
  };

  const handleProcessRecurring = (template: RecurringTemplate) => {
    if (confirm(t('common.confirm'))) {
      processRecurring(template);
      notify('Recurring transaction processed', 'success');
    }
  };

  const handleDeleteAccount = (id: string) => {
    const success = deleteAccount(id);
    if (!success) {
      notify('Cannot delete account with balance or history', 'error');
    } else {
      notify('Account deleted', 'success');
    }
  };

  const handleVoidTransaction = (id: string) => {
    if (confirm(t('accounting.void_confirm'))) {
      try {
        voidTransaction(id);
        notify('Transaction voided', 'warning');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    }
  };

  const handleViewTransaction = (tx: Transaction) => {
    setSelectedTransaction(tx);
    setModalType('detail');
  };

  const getModalTitle = () => {
    if (modalType === 'transaction') return t('accounting.new_tx');
    if (modalType === 'account') return t('accounting.new_account');
    if (modalType === 'recurring') return t('accounting.new_template');
    return '';
  };

  // If viewing ledger, show different UI
  if (selectedAccount) {
    return (
      <div className="p-4 md:p-6 space-y-6">
        <AccountLedger 
          account={selectedAccount} 
          transactions={transactions} 
          onBack={() => setSelectedAccount(null)} 
        />
      </div>
    );
  }

  const handleAddClick = () => {
    if (activeTab === 'accounts') setModalType('account');
    else if (activeTab === 'recurring') setModalType('recurring');
    else setModalType('transaction');
  };

  return (
    <div className="p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{t('nav.accounting')}</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm">{t('settings.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          {(activeTab === 'accounts' || activeTab === 'journal') && (
            <ExportManager
              data={exportData}
              module="accounting"
              defaultColumns={exportColumns}
              filename={activeTab === 'accounts' ? 'chart-of-accounts' : 'general-ledger'}
            />
          )}
          <button 
            onClick={handleAddClick}
            className={`flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white ${activeTab === 'accounts' ? 'bg-green-600 hover:bg-green-700' : 'bg-blue-600 hover:bg-blue-700'}`}
          >
            <Icon name="plus" className="w-5 h-5 mr-2" />
            {activeTab === 'accounts' ? t('accounting.new_account') : activeTab === 'recurring' ? t('accounting.new_template') : t('accounting.new_tx')}
          </button>
        </div>
      </div>

      {/* Tabs & Controls */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 border-b border-gray-300 dark:border-gray-600 pb-1">
        {/* Tabs */}
        <div className="flex space-x-2 w-full xl:w-auto overflow-x-auto">
          <button
            onClick={() => setActiveTab('accounts')}
            className={`px-4 py-3 text-sm font-medium transition-all whitespace-nowrap rounded-t-lg ${
              activeTab === 'accounts'
                ? 'bg-green-100 text-green-700 border-b-2 border-green-600'
                : 'text-gray-500 dark:text-gray-400 hover:text-light-text dark:hover:text-dark-text hover:bg-gray-50 dark:hover:bg-gray-800'
            }`}
          >
            {t('accounting.accounts')}
          </button>
          <button
            onClick={() => setActiveTab('journal')}
            className={`px-4 py-3 text-sm font-medium transition-all whitespace-nowrap rounded-t-lg ${
              activeTab === 'journal'
                ? 'bg-blue-100 text-blue-700 border-b-2 border-blue-600'
                : 'text-gray-500 dark:text-gray-400 hover:text-light-text dark:hover:text-dark-text hover:bg-gray-50 dark:hover:bg-gray-800'
            }`}
          >
            {t('accounting.journal')}
          </button>
          <button
            onClick={() => setActiveTab('recurring')}
            className={`px-4 py-3 text-sm font-medium transition-all whitespace-nowrap rounded-t-lg ${
              activeTab === 'recurring'
                ? 'bg-orange-100 text-orange-700 border-b-2 border-orange-600'
                : 'text-gray-500 dark:text-gray-400 hover:text-light-text dark:hover:text-dark-text hover:bg-gray-50 dark:hover:bg-gray-800'
            }`}
          >
            {t('accounting.recurring')}
          </button>
          <button
            onClick={() => setActiveTab('analytics')}
            className={`px-4 py-3 text-sm font-medium transition-all whitespace-nowrap rounded-t-lg ${
              activeTab === 'analytics'
                ? 'bg-purple-100 text-purple-700 border-b-2 border-purple-600'
                : 'text-gray-500 dark:text-gray-400 hover:text-light-text dark:hover:text-dark-text hover:bg-gray-50 dark:hover:bg-gray-800'
            }`}
          >
            {t('analytics')}
          </button>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3 w-full xl:w-auto items-center">
          {activeTab === 'journal' && (
            <>
              {/* Project Filter */}
              <div className="relative">
                <select
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-2 text-sm text-gray-900 dark:text-gray-100 outline-none focus:ring-1 focus:ring-blue-500 w-32 sm:w-40"
                >
                  <option value="">{t('accounting.filter.project')}</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>{p.code}</option>
                  ))}
                </select>
              </div>

              {/* Date Range */}
              <div className="flex items-center gap-2 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg p-1">
                <input 
                  type="date" 
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="bg-transparent text-sm px-2 py-1 outline-none text-gray-900 dark:text-gray-100"
                />
                <span className="text-gray-400">-</span>
                <input 
                  type="date" 
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="bg-transparent text-sm px-2 py-1 outline-none text-gray-900 dark:text-gray-100"
                />
                {(startDate || endDate) && (
                   <button onClick={() => { setStartDate(''); setEndDate(''); }} className="p-1 text-gray-400 hover:text-red-500">
                     <Icon name="close" className="w-4 h-4" />
                   </button>
                )}
              </div>
            </>
          )}

          {/* Search */}
          <div className="relative w-full sm:w-56">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Icon name="search" className="h-4 w-4 text-gray-400" />
            </div>
            <input
              type="text"
              placeholder={t('common.search')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="block w-full pl-10 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg leading-5 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-600 sm:text-sm transition-colors"
            />
          </div>
        </div>
      </div>

      {/* Content Area */}
      {activeTab === 'analytics' ? (
        <div className="mt-4">
          <FinancialAnalytics />
        </div>
      ) : (
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-300 dark:border-gray-600 shadow-sm min-h-[400px] flex flex-col">
        {activeTab === 'accounts' && (
          <>
            <AccountsTable 
              accounts={accountPagination.currentData} 
              onDelete={handleDeleteAccount} 
              onView={(acc) => setSelectedAccount(acc)}
            />
            <Pagination 
              currentPage={accountPagination.currentPage}
              maxPage={accountPagination.maxPage}
              pageSize={accountPagination.pageSize}
              totalItems={accountPagination.totalItems}
              startIndex={accountPagination.startIndex}
              endIndex={accountPagination.endIndex}
              onNext={accountPagination.next}
              onPrev={accountPagination.prev}
              onPageSizeChange={accountPagination.setPageSize}
            />
          </>
        )}
        
        {activeTab === 'journal' && (
          <>
            <JournalTable 
              transactions={journalPagination.currentData} 
              onVoid={handleVoidTransaction}
              onView={handleViewTransaction}
            />
            <Pagination 
              currentPage={journalPagination.currentPage}
              maxPage={journalPagination.maxPage}
              pageSize={journalPagination.pageSize}
              totalItems={journalPagination.totalItems}
              startIndex={journalPagination.startIndex}
              endIndex={journalPagination.endIndex}
              onNext={journalPagination.next}
              onPrev={journalPagination.prev}
              onPageSizeChange={journalPagination.setPageSize}
            />
          </>
        )}

        {activeTab === 'recurring' && (
          <RecurringList
            templates={recurringTemplates}
            accounts={accounts}
            onProcess={handleProcessRecurring}
            onDelete={deleteRecurringTemplate}
            onToggle={(id, active) => updateRecurringTemplate(id, { active })}
          />
        )}
      </div>
      )}

      {/* Standard Modals */}
      <Modal 
        isOpen={!!modalType && modalType !== 'detail'} 
        onClose={() => setModalType(null)}
        title={getModalTitle()}
      >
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
      </Modal>

      {/* Detail Modal */}
      <TransactionDetailModal
        isOpen={modalType === 'detail'}
        onClose={() => setModalType(null)}
        transaction={selectedTransaction}
        accounts={accounts}
        companyName={settings.companyName || 'My Company'}
      />
    </div>
  );
};


