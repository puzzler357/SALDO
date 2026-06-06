import React, { useState, useEffect, useMemo } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Account, BudgetMap } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { Icon } from '../../components/Icons';
import { useNotification } from '../../context/NotificationContext';
import { FinancialCalendar } from './components/FinancialCalendar';

type PlanningTab = 'budget' | 'calendar';

export const Planning: React.FC = () => {
  const { accounts, transactions, invoices, bills, recurringTemplates } = useAccounting();
  const { t } = useLanguage();
  const { notify } = useNotification();

  const [activeTab, setActiveTab] = useState<PlanningTab>('calendar');
  const [budgets, setBudgets] = useState<BudgetMap>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<string>('');

  // Load budgets from local storage
  useEffect(() => {
    const saved = localStorage.getItem('gas_budgets');
    if (saved) {
      try {
        setBudgets(JSON.parse(saved));
      } catch (e) {
        console.error('Failed to load budgets', e);
      }
    }
  }, []);

  // Calculate Total Liquid Assets (Cash/Bank) for Forecast
  const currentCashBalance = useMemo(() => {
    return accounts
      .filter(a => a.type === 'ASSET' && (a.code.startsWith('10') || a.name.toLowerCase().match(/kassa|bank|cash|касса|банк/)))
      .reduce((sum, a) => sum + a.balance, 0);
  }, [accounts]);

  const saveBudget = (accountId: string, amount: number) => {
    const newBudgets = { ...budgets, [accountId]: amount };
    setBudgets(newBudgets);
    localStorage.setItem('gas_budgets', JSON.stringify(newBudgets));
    setEditingId(null);
    notify('Budget updated', 'success');
  };

  const startEdit = (accountId: string, currentVal: number) => {
    setEditingId(accountId);
    setEditValue(currentVal > 0 ? currentVal.toString() : '');
  };

  // Logic: Calculate current month expense per account
  const currentMonthData = useMemo(() => {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const currentDay = now.getDate();

    const expenseAccounts = accounts.filter(a => a.type === 'EXPENSE');
    const monthlyTx = transactions.filter(tx => 
      tx.date >= startOfMonth && 
      tx.status !== 'VOIDED' && 
      tx.status !== 'VOID'
    );

    return expenseAccounts.map(acc => {
      const spent = monthlyTx.reduce((sum, tx) => {
        if (tx.debitAccountId === acc.id) return sum + tx.amount;
        if (tx.creditAccountId === acc.id) return sum - tx.amount;
        return sum;
      }, 0);

      const budget = budgets[acc.id] || 0;
      const percent = budget > 0 ? (spent / budget) * 100 : 0;
      const projected = currentDay > 0 ? (spent / currentDay) * daysInMonth : 0;

      return {
        ...acc,
        spent,
        budget,
        percent,
        projected,
        remaining: budget - spent
      };
    }).sort((a, b) => b.percent - a.percent);
  }, [accounts, transactions, budgets]);

  const totalBudget = currentMonthData.reduce((sum, item) => sum + item.budget, 0);
  const totalSpent = currentMonthData.reduce((sum, item) => sum + item.spent, 0);
  const totalPercent = totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0;

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-light-text dark:text-dark-text">{t('planning.title')}</h1>
          <p className="text-light-textSec dark:text-dark-textSec text-sm">
            {t('planning.subtitle')}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex space-x-2 border-b border-light-border dark:border-dark-border">
        <button
          onClick={() => setActiveTab('calendar')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors flex items-center ${
            activeTab === 'calendar' ? 'bg-[color:var(--iris)]/15 text-[var(--iris)] border-b-2 border-[color:var(--iris)]' : 'text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-light-bg dark:hover:bg-dark-bg'
          }`}
        >
          <Icon name="clock" className="w-4 h-4 mr-2" />
          {t('planning.tab.calendar')}
        </button>
        <button
          onClick={() => setActiveTab('budget')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors flex items-center ${
            activeTab === 'budget' ? 'bg-[color:var(--iris)]/15 text-[var(--iris)] border-b-2 border-[color:var(--iris)]' : 'text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-light-bg dark:hover:bg-dark-bg'
          }`}
        >
          <Icon name="target" className="w-4 h-4 mr-2" />
          {t('planning.tab.budget')}
        </button>
      </div>

      {activeTab === 'calendar' && (
        <FinancialCalendar 
          invoices={invoices}
          bills={bills}
          recurring={recurringTemplates}
          currentCashBalance={currentCashBalance}
        />
      )}

      {activeTab === 'budget' && (
        <div className="space-y-6 animate-fade-in-up">
          {/* Overview Card */}
          <div className="bg-light-card dark:bg-dark-card p-6 rounded-xl border border-light-border dark:border-dark-border shadow-sm flex flex-col md:flex-row items-center gap-8">
            <div className="flex-1 w-full">
              <div className="flex justify-between mb-2">
                <span className="font-medium text-light-text dark:text-dark-text">{t('planning.total_budget')}</span>
                <span className="font-bold text-light-text dark:text-dark-text">
                  {formatCurrency(totalSpent)} / {formatCurrency(totalBudget)}
                </span>
              </div>
              <div className="w-full bg-light-border dark:bg-dark-border rounded-full h-4 overflow-hidden">
                <div 
                  className={`h-4 rounded-full transition-all duration-500 ${
                    totalPercent > 100 ? 'bg-[color:var(--coral)]' : totalPercent > 85 ? 'bg-[color:var(--amber)]' : 'bg-[color:var(--mint)]'
                  }`}
                  style={{ width: `${Math.min(totalPercent, 100)}%` }}
                />
              </div>
              <p className="text-xs text-light-textSec dark:text-dark-textSec mt-2 text-right">
                {totalPercent.toFixed(1)}% {t('planning.progress')}
              </p>
            </div>
            <div className="bg-[color:var(--iris)]/12 dark:bg-[color:var(--iris)]/20 p-4 rounded-lg min-w-[200px] text-center border border-[color:var(--iris)]/35 dark:border-[color:var(--iris)]/35">
              <div className="text-sm text-[var(--iris)] dark:text-[var(--iris)] font-medium mb-1">{t('planning.forecast_end')}</div>
              <div className="text-xl font-bold text-[var(--iris)] dark:text-[var(--iris)]">
                {formatCurrency(currentMonthData.reduce((sum, i) => sum + i.projected, 0))}
              </div>
            </div>
          </div>

          {/* Budget Table */}
          <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-bg dark:bg-dark-bg/50 border-b border-light-border dark:border-dark-border text-xs uppercase text-light-textSec dark:text-dark-textSec">
                    <th className="py-3 px-4 w-1/3">{t('planning.table.expense_item')}</th>
                    <th className="py-3 px-4 text-right">{t('planning.limit')}</th>
                    <th className="py-3 px-4 text-right">{t('planning.fact')}</th>
                    <th className="py-3 px-4 w-1/4">{t('planning.progress')}</th>
                    <th className="py-3 px-4 text-right">{t('planning.remaining')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-border dark:divide-dark-border">
                  {currentMonthData.map(item => (
                    <tr key={item.id} className="hover:bg-light-bg dark:hover:bg-dark-bg/30 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-light-text dark:text-dark-text">{item.name}</div>
                        <div className="text-xs font-mono text-light-textSec dark:text-dark-textSec">{item.code}</div>
                      </td>
                      
                      <td className="py-3 px-4 text-right">
                        {editingId === item.id ? (
                          <div className="flex items-center justify-end gap-2">
                            <input
                              type="number"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              className="w-24 px-2 py-1 text-right text-sm border border-[color:var(--iris)] rounded bg-light-card dark:bg-dark-card text-light-text dark:text-dark-text outline-none"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveBudget(item.id, Number(editValue));
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                            />
                            <button onClick={() => saveBudget(item.id, Number(editValue))} className="text-[var(--mint)] hover:text-[color:var(--mint)]/85">
                              <Icon name="arrowRight" className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <div 
                            onClick={() => startEdit(item.id, item.budget)}
                            className="cursor-pointer hover:bg-light-bg dark:hover:bg-dark-bg px-2 py-1 rounded inline-block transition-colors group"
                          >
                            <span className="font-mono">{formatCurrency(item.budget)}</span>
                            <span className="ml-2 text-light-textSec dark:text-dark-textSec opacity-0 group-hover:opacity-100 text-xs">✎</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right font-medium text-light-text dark:text-dark-text">
                        {formatCurrency(item.spent)}
                      </td>

                      <td className="py-3 px-4 align-middle">
                        <div className="w-full bg-light-border dark:bg-dark-border rounded-full h-2.5 overflow-hidden">
                          <div 
                            className={`h-2.5 rounded-full ${
                              item.percent > 100 ? 'bg-[color:var(--coral)]' : item.percent > 80 ? 'bg-[color:var(--amber)]' : 'bg-[color:var(--mint)]'
                            }`}
                            style={{ width: `${Math.min(item.percent, 100)}%` }}
                          />
                        </div>
                        <div className="text-xs text-right mt-1 text-light-textSec dark:text-dark-textSec">
                          {item.percent.toFixed(0)}%
                        </div>
                      </td>

                      <td className={`py-3 px-4 text-right font-mono font-bold ${item.remaining < 0 ? 'text-[var(--coral)]' : 'text-[var(--mint)]'}`}>
                        {formatCurrency(item.remaining)}
                      </td>
                    </tr>
                  ))}
                  {currentMonthData.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-light-textSec dark:text-dark-textSec">
                        {t('common.no_items')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
