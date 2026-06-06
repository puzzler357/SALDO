import React, { useMemo } from 'react';
import { Account, Transaction } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { Icon } from '../../../components/Icons';
import { useLanguage } from '../../../context/LanguageContext';

interface AccountLedgerProps {
  account: Account;
  transactions: Transaction[];
  onBack: () => void;
}

export const AccountLedger: React.FC<AccountLedgerProps> = ({ account, transactions, onBack }) => {
  const { t } = useLanguage();
  // Filter transactions related to this account
  const accountTransactions = useMemo(() => {
    return transactions
      .filter(t => t.debitAccountId === account.id || t.creditAccountId === account.id)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [transactions, account.id]);

  const accountCurrency = account.currency || 'TMT';

  // Calculate Running Balance in Account Currency
  const ledgerData = useMemo(() => {
    let balance = 0;
    const isNaturalDebit = ['ASSET', 'EXPENSE'].includes(account.type);

    return accountTransactions.map(tx => {
      const isDebit = tx.debitAccountId === account.id;
      
      // Calculate Amount in Account Currency
      let amountInAccCurrency = tx.amount; // Base Amount (TMT) by default
      const txRate = tx.exchangeRate || 1;

      if (accountCurrency !== 'TMT') {
         // Simplification: Divide by rate to get Foreign Amount
         amountInAccCurrency = tx.amount / txRate;
      }

      // Logic for Running Balance
      if (isNaturalDebit) {
        balance += isDebit ? amountInAccCurrency : -amountInAccCurrency;
      } else {
        balance += isDebit ? -amountInAccCurrency : amountInAccCurrency;
      }

      return {
        ...tx,
        isDebit,
        amountInAccCurrency,
        runningBalance: balance
      };
    });
  }, [accountTransactions, account, accountCurrency]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center space-x-4 border-b border-light-border dark:border-dark-border pb-4">
        <button 
          onClick={onBack}
          className="p-2 rounded-lg hover:bg-light-bg dark:hover:bg-dark-bg transition-colors"
        >
          <Icon name="arrowRight" className="w-5 h-5 transform rotate-180" />
        </button>
        <div>
          <h2 className="text-xl font-bold text-light-text dark:text-dark-text flex items-center">
            <span className="font-mono mr-2 opacity-75">{account.code}</span>
            {account.name}
          </h2>
          <div className="text-sm text-light-textSec dark:text-dark-textSec">
            {t('ledger.title')} • {t(`account.type.${account.type.toLowerCase()}`)} • {t('ledger.balance')}: <span className="font-bold text-light-text dark:text-dark-text">{formatCurrency(account.balance, accountCurrency)}</span>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-light-bg dark:bg-dark-bg border-b border-light-border dark:border-dark-border text-light-textSec dark:text-dark-textSec text-xs uppercase">
              <th className="py-3 px-4 w-32">{t('common.date')}</th>
              <th className="py-3 px-4 w-32">Ref</th>
              <th className="py-3 px-4">{t('common.description')}</th>
              <th className="py-3 px-4">Корр. счет</th>
              <th className="py-3 px-4 text-right text-[var(--mint)] dark:text-[var(--mint)]">{t('accounting.debit')} ({accountCurrency})</th>
              <th className="py-3 px-4 text-right text-[var(--coral)] dark:text-[var(--coral)]">{t('accounting.credit')} ({accountCurrency})</th>
              <th className="py-3 px-4 text-right font-bold">{t('accounting.table.balance')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-border dark:divide-dark-border">
            {ledgerData.length === 0 ? (
               <tr>
                 <td colSpan={7} className="py-8 text-center text-light-textSec dark:text-dark-textSec">
                   {t('ledger.empty')}
                 </td>
               </tr>
            ) : (
              ledgerData.map(row => {
                const isVoided = row.status === 'VOIDED';
                const counterAccount = row.isDebit ? row.creditAccountName : row.debitAccountName;

                return (
                  <tr key={row.id} className={`hover:bg-light-bg dark:hover:bg-dark-bg transition-colors ${isVoided ? 'opacity-50 line-through' : ''}`}>
                    <td className="py-2 px-4 text-sm whitespace-nowrap">{new Date(row.date).toLocaleDateString()}</td>
                    <td className="py-2 px-4 text-xs font-mono text-light-textSec dark:text-dark-textSec">{row.reference || '-'}</td>
                    <td className="py-2 px-4 text-sm">{row.description}</td>
                    <td className="py-2 px-4 text-sm font-mono text-light-textSec dark:text-dark-textSec bg-light-bg dark:bg-dark-bg rounded px-1 w-min whitespace-nowrap">
                      {counterAccount}
                    </td>
                    <td className="py-2 px-4 text-right font-mono text-sm">
                      {row.isDebit ? formatCurrency(row.amountInAccCurrency, accountCurrency) : '-'}
                    </td>
                    <td className="py-2 px-4 text-right font-mono text-sm">
                      {!row.isDebit ? formatCurrency(row.amountInAccCurrency, accountCurrency) : '-'}
                    </td>
                    <td className="py-2 px-4 text-right font-mono text-sm font-bold">
                      {formatCurrency(row.runningBalance, accountCurrency)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};


