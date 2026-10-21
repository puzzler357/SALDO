import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Invoice, InventoryItem, Account, Transaction, BudgetMap } from '../../../types';
import { Icon } from '../../../components/Icons';
import { formatCurrency } from '../../../utils/formatters';
import { useLanguage } from '../../../context/LanguageContext';
import { BudgetsRepo } from '../../../db/sql/repositories';
import { endOfMonth, formatISODate, startOfMonth, todayISO } from '../../../utils/dates';

interface WidgetProps {
  invoices: Invoice[];
  inventory: InventoryItem[];
  accounts: Account[];
  transactions: Transaction[];
}

export const ActionableWidgets: React.FC<WidgetProps> = ({ invoices, inventory, accounts, transactions }) => {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const today = todayISO();

  // 1. Overdue Invoices
  const overdueInvoices = useMemo(() => {
    return invoices
      .filter(inv => inv.status === 'POSTED' && inv.dueDate < today)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 5); // Show top 5
  }, [invoices, today]);

  // 2. Low Stock Items (Threshold < 5)
  const lowStockItems = useMemo(() => {
    return inventory
      .filter(item => item.quantity < 5)
      .sort((a, b) => a.quantity - b.quantity)
      .slice(0, 5);
  }, [inventory]);

  // Budgets are read once; the planning screen is where they are edited.
  const [budgets, setBudgets] = useState<BudgetMap>({});

  useEffect(() => {
    BudgetsRepo.get()
      .then(setBudgets)
      .catch(e => console.error('Failed to load budgets', e));
  }, []);

  // 3. Budget Alerts (> 90% utilization)
  const budgetAlerts = useMemo(() => {
    if (!Object.keys(budgets).length) return [];

    // Местный месяц: местная полночь 1-го числа через toISOString давала
    // последний день прошлого месяца, и в январе в бюджет попадало 31 декабря.
    const monthStart = startOfMonth(today);
    const monthFinish = endOfMonth(today);
    
    const expenseAccs = accounts.filter(a => a.type === 'EXPENSE');
    const alerts: { name: string, percent: number, remaining: number }[] = [];

    expenseAccs.forEach(acc => {
      const budget = budgets[acc.id] || 0;
      if (budget === 0) return;

      const spent = transactions
        .filter(tx => 
          tx.date >= monthStart && 
          tx.date <= monthFinish &&
          tx.status !== 'VOIDED' && 
          tx.status !== 'VOID' &&
          (tx.debitAccountId === acc.id || tx.creditAccountId === acc.id)
        )
        .reduce((sum, tx) => {
          if (tx.debitAccountId === acc.id) return sum + tx.amount;
          if (tx.creditAccountId === acc.id) return sum - tx.amount; // Reversal
          return sum;
        }, 0);

      const percent = (spent / budget) * 100;
      if (percent >= 90) {
        alerts.push({ name: acc.name, percent, remaining: budget - spent });
      }
    });

    return alerts.sort((a, b) => b.percent - a.percent).slice(0, 5);
  }, [accounts, transactions, budgets]);

  if (overdueInvoices.length === 0 && lowStockItems.length === 0 && budgetAlerts.length === 0) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
      {/* Overdue Invoices */}
      {overdueInvoices.length > 0 && (
        <div className="bg-[color:var(--coral)]/12 border border-[color:var(--coral)]/35 dark:border-[color:var(--coral)]/40 rounded-xl p-5 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-bold text-[var(--coral)] flex items-center">
              <Icon name="clock" className="w-5 h-5 mr-2" />
              {t('dashboard.alerts.overdue')}
            </h3>
            <button onClick={() => navigate('/invoices')} className="text-xs text-[var(--coral)] hover:underline">
              {t('common.view')}
            </button>
          </div>
          <div className="space-y-3">
            {overdueInvoices.map(inv => (
              <div key={inv.id} className="flex justify-between items-center text-sm bg-[var(--bg-surface)] p-2 rounded border border-[color:var(--coral)]/25 dark:border-[color:var(--coral)]/30">
                <div className="truncate pr-2">
                  <div className="font-medium text-[var(--text-1)]">{inv.customerName}</div>
                  <div className="text-xs text-[var(--coral)]">Due: {formatISODate(inv.dueDate)}</div>
                </div>
                <div className="font-mono font-bold text-[var(--coral)] whitespace-nowrap">
                  {formatCurrency(inv.total)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Low Stock */}
      {lowStockItems.length > 0 && (
        <div className="bg-[color:var(--amber)]/12 border border-[color:var(--amber)]/35 dark:border-[color:var(--amber)]/40 rounded-xl p-5 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-bold text-[var(--amber)] flex items-center">
              <Icon name="cube" className="w-5 h-5 mr-2" />
              {t('dashboard.alerts.low_stock')}
            </h3>
            <button onClick={() => navigate('/inventory')} className="text-xs text-[var(--amber)] hover:underline">
              {t('common.view')}
            </button>
          </div>
          <div className="space-y-3">
            {lowStockItems.map(item => (
              <div key={item.id} className="flex justify-between items-center text-sm bg-[var(--bg-surface)] p-2 rounded border border-[color:var(--amber)]/25 dark:border-[color:var(--amber)]/30">
                <div className="truncate pr-2">
                  <div className="font-medium text-[var(--text-1)]">{item.name}</div>
                  <div className="text-xs text-[var(--text-2)]">{item.sku}</div>
                </div>
                <div className="font-bold text-[var(--amber)] whitespace-nowrap bg-[color:var(--amber)]/15 px-2 py-0.5 rounded text-xs">
                  {item.quantity} {item.unit}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Budget Alerts */}
      {budgetAlerts.length > 0 && (
        <div className="bg-[color:var(--amber)]/12 border border-[color:var(--amber)]/35 dark:border-[color:var(--amber)]/40 rounded-xl p-5 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-bold text-[var(--amber)] flex items-center">
              <Icon name="target" className="w-5 h-5 mr-2" />
              {t('dashboard.alerts.budget')}
            </h3>
            <button onClick={() => navigate('/planning')} className="text-xs text-[var(--amber)] hover:underline">
              {t('common.view')}
            </button>
          </div>
          <div className="space-y-3">
            {budgetAlerts.map((alert, idx) => (
              <div key={idx} className="bg-[var(--bg-surface)] p-2 rounded border border-[color:var(--amber)]/25 dark:border-[color:var(--amber)]/30">
                <div className="flex justify-between text-sm mb-1">
                  <span className="font-medium text-[var(--text-1)]">{alert.name}</span>
                  <span className="text-[var(--amber)] font-bold">{alert.percent.toFixed(0)}%</span>
                </div>
                <div className="w-full bg-[var(--bg-sunken)] rounded-full h-1.5">
                  <div 
                    className="h-1.5 rounded-full bg-[color:var(--coral)]" 
                    style={{ width: `${Math.min(alert.percent, 100)}%` }} 
                  />
                </div>
                <div className="text-xs text-right text-[var(--text-2)] mt-1">
                  Rem: {formatCurrency(alert.remaining)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};