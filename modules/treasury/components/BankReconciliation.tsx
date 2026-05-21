import React, { useState, useMemo } from 'react';
import { useAccounting } from '../../../context/AccountingContext';
import { useLanguage } from '../../../context/LanguageContext';
import { Icon } from '../../../components/Icons';
import { formatCurrency } from '../../../utils/formatters';
import { Account, Transaction } from '../../../types';

interface BankLine {
  id: string;
  date: string;
  description: string;
  amount: number;
  matchedTxId?: string;
  isIgnored?: boolean;
}

export const BankReconciliation: React.FC = () => {
  const { transactions, accounts, addTransaction, toggleReconciled } = useAccounting();
  const { t } = useLanguage();
  
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [bankLines, setBankLines] = useState<BankLine[]>([]);
  const [draggedTxId, setDraggedTxId] = useState<string | null>(null);

  // Filter accounts for Asset/Bank
  const bankAccounts = accounts.filter(a => a.type === 'ASSET' && (a.name.toLowerCase().includes('bank') || a.name.toLowerCase().includes('cash')));

  // Unreconciled System Transactions for selected account
  const systemTransactions = useMemo(() => {
    if (!selectedAccountId) return [];
    return transactions.filter(tx => 
      (tx.debitAccountId === selectedAccountId || tx.creditAccountId === selectedAccountId) &&
      !tx.isReconciled &&
      tx.status === 'POSTED'
    ).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [transactions, selectedAccountId]);

  // Simulate Bank Feed
  const simulateBankFeed = () => {
    if (!selectedAccountId) return;
    
    // Create lines based on real transactions + some noise
    const lines: BankLine[] = systemTransactions.slice(0, 5).map(tx => {
      const isDebit = tx.debitAccountId === selectedAccountId;
      // In bank statement: Money In = Credit, Money Out = Debit (usually). 
      // But for UI simplicity, let's just show + / - relative to balance.
      // If tx Debit Asset -> Asset increases -> Bank shows +
      const amount = isDebit ? tx.amount : -tx.amount;
      
      return {
        id: `bank-${Date.now()}-${Math.random()}`,
        date: tx.date,
        description: `${t('treasury.recon.bank_transfer')}: ${tx.description.substring(0, 15)}...`,
        amount: amount,
      };
    });

    // Add noise (Fees, Interest)
    lines.push({
      id: `bank-fee-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      description: t('treasury.recon.bank_fee'),
      amount: -15.00
    });

    setBankLines(lines);
  };

  const autoMatch = () => {
    setBankLines(prev => prev.map(line => {
      if (line.matchedTxId || line.isIgnored) return line;
      
      // Simple matching logic: Same Amount & Date close
      const match = systemTransactions.find(tx => {
        const isDebit = tx.debitAccountId === selectedAccountId;
        const txAmt = isDebit ? tx.amount : -tx.amount;
        return Math.abs(txAmt - line.amount) < 0.01; // Exact amount check
      });

      if (match) return { ...line, matchedTxId: match.id };
      return line;
    }));
  };

  const handleCreateTx = (line: BankLine) => {
    if (!selectedAccountId) return;
    
    const isExpense = line.amount < 0;
    
    // Try to find a default expense/revenue account
    const expenseAcc = accounts.find(a => a.type === 'EXPENSE');
    const revenueAcc = accounts.find(a => a.type === 'REVENUE');

    if (isExpense && expenseAcc) {
      const newTx = addTransaction({
        date: line.date,
        description: line.description,
        amount: Math.abs(line.amount),
        debitAccountId: expenseAcc.id,
        creditAccountId: selectedAccountId,
        reference: 'BANK-AUTO'
      });
      // Auto-match the new tx
      setBankLines(prev => prev.map(l => l.id === line.id ? { ...l, matchedTxId: newTx.id } : l));
    } else if (!isExpense && revenueAcc) {
      const newTx = addTransaction({
        date: line.date,
        description: line.description,
        amount: Math.abs(line.amount),
        debitAccountId: selectedAccountId,
        creditAccountId: revenueAcc.id,
        reference: 'BANK-AUTO'
      });
      setBankLines(prev => prev.map(l => l.id === line.id ? { ...l, matchedTxId: newTx.id } : l));
    } else {
      alert(t('treasury.recon.no_match_account'));
    }
  };

  const confirmReconciliation = () => {
    // 1. Mark matched system tx as reconciled
    bankLines.forEach(line => {
      if (line.matchedTxId) {
        toggleReconciled(line.matchedTxId);
      }
    });
    // 2. Clear matched lines from view
    setBankLines(prev => prev.filter(l => !l.matchedTxId && !l.isIgnored));
    alert(t('treasury.recon.success'));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border">
        <div>
          <h2 className="text-lg font-bold text-light-text dark:text-dark-text">{t('treasury.tab.reconcile')}</h2>
          <p className="text-sm text-light-textSec dark:text-dark-textSec">{t('treasury.recon.select_hint')}</p>
        </div>
        <div className="flex gap-2">
          <select 
            value={selectedAccountId}
            onChange={e => { setSelectedAccountId(e.target.value); setBankLines([]); }}
            className="bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary min-w-[200px]"
          >
            <option value="">{t('treasury.recon.select_placeholder')}</option>
            {bankAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <button 
            onClick={simulateBankFeed} 
            disabled={!selectedAccountId}
            className="px-4 py-2 bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 rounded-lg font-medium hover:bg-blue-200 disabled:opacity-50"
          >
            {t('treasury.recon.load_demo')}
          </button>
          <button 
            onClick={autoMatch} 
            disabled={bankLines.length === 0}
            className="px-4 py-2 bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 rounded-lg font-medium hover:bg-purple-200 disabled:opacity-50"
          >
            {t('treasury.recon.auto_match')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-[calc(100vh-300px)]">
        {/* Left: Bank Lines */}
        <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border flex flex-col overflow-hidden">
          <div className="p-3 bg-gray-50 dark:bg-gray-800 border-b border-light-border dark:border-dark-border font-bold text-gray-700 dark:text-gray-300 flex justify-between">
            <span>{t('treasury.recon.bank_stmt')}</span>
            <span className="text-xs font-normal opacity-70">{bankLines.length} {t('treasury.recon.lines_count')}</span>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-2">
            {bankLines.length === 0 && <div className="text-center text-gray-400 py-8">{t('treasury.recon.no_stmt')}</div>}
            {bankLines.map(line => (
              <div 
                key={line.id} 
                className={`p-3 rounded-lg border transition-all ${
                  line.matchedTxId 
                    ? 'bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-800' 
                    : 'bg-white dark:bg-dark-bg border-light-border dark:border-dark-border'
                }`}
              >
                <div className="flex justify-between items-start mb-1">
                  <span className="font-mono text-xs text-gray-500">{line.date}</span>
                  <span className={`font-bold font-mono ${line.amount > 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {formatCurrency(line.amount)}
                  </span>
                </div>
                <div className="text-sm text-light-text dark:text-dark-text mb-2">{line.description}</div>
                
                {!line.matchedTxId && (
                  <div className="flex justify-end gap-2">
                    <button 
                      onClick={() => handleCreateTx(line)}
                      className="text-xs px-2 py-1 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded hover:bg-blue-100"
                    >
                      {t('treasury.recon.create_tx')}
                    </button>
                  </div>
                )}
                {line.matchedTxId && (
                  <div className="text-xs text-green-600 dark:text-green-400 flex items-center">
                    <Icon name="scan" className="w-3 h-3 mr-1" /> {t('treasury.recon.matched')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Right: System Transactions */}
        <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border flex flex-col overflow-hidden">
          <div className="p-3 bg-gray-50 dark:bg-gray-800 border-b border-light-border dark:border-dark-border font-bold text-gray-700 dark:text-gray-300 flex justify-between">
            <span>{t('treasury.recon.system_unrec')}</span>
            <span className="text-xs font-normal opacity-70">{systemTransactions.length} {t('treasury.recon.tx_count')}</span>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-2">
            {systemTransactions.length === 0 && <div className="text-center text-gray-400 py-8">{t('treasury.recon.all_matched')}</div>}
            {systemTransactions.map(tx => {
               const isDebit = tx.debitAccountId === selectedAccountId;
               const amount = isDebit ? tx.amount : -tx.amount;
               
               // Check if this tx is matched by any bank line
               const isMatched = bankLines.some(l => l.matchedTxId === tx.id);

               return (
                <div 
                  key={tx.id} 
                  className={`p-3 rounded-lg border transition-all ${
                    isMatched
                      ? 'bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-800 opacity-70' 
                      : 'bg-white dark:bg-dark-bg border-light-border dark:border-dark-border'
                  }`}
                >
                  <div className="flex justify-between items-start mb-1">
                    <span className="font-mono text-xs text-gray-500">{tx.date}</span>
                    <span className={`font-bold font-mono ${amount > 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {formatCurrency(amount)}
                    </span>
                  </div>
                  <div className="text-sm text-light-text dark:text-dark-text">{tx.description}</div>
                  <div className="text-xs text-gray-400 mt-1">{isDebit ? t('treasury.recon.in') : t('treasury.recon.out')}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};