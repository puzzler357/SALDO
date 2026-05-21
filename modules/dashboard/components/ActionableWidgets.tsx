import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Invoice, InventoryItem, Account, Transaction, BudgetMap } from '../../../types';
import { Icon } from '../../../components/Icons';
import { formatCurrency } from '../../../utils/formatters';
import { useLanguage } from '../../../context/LanguageContext';

interface WidgetProps {
  invoices: Invoice[];
  inventory: InventoryItem[];
  accounts: Account[];
  transactions: Transaction[];
}

export const ActionableWidgets: React.FC<WidgetProps> = ({ invoices, inventory, accounts, transactions }) => {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const today = new Date().toISOString().split('T')[0];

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

  // 3. Budget Alerts (> 90% utilization)
  const budgetAlerts = useMemo(() => {
    const savedBudgets = localStorage.getItem('gas_budgets');
    if (!savedBudgets) return [];
    
    const budgets: BudgetMap = JSON.parse(savedBudgets);
    const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0];
    
    const expenseAccs = accounts.filter(a => a.type === 'EXPENSE');
    const alerts: { name: string, percent: number, remaining: number }[] = [];

    expenseAccs.forEach(acc => {
      const budget = budgets[acc.id] || 0;
      if (budget === 0) return;

      const spent = transactions
        .filter(tx => 
          tx.date >= startOfMonth && 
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
  }, [accounts, transactions]);

  if (overdueInvoices.length === 0 && lowStockItems.length === 0 && budgetAlerts.length === 0) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
      {/* Overdue Invoices */}
      {overdueInvoices.length > 0 && (
        <div className="bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800 rounded-xl p-5 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-bold text-red-800 dark:text-red-300 flex items-center">
              <Icon name="clock" className="w-5 h-5 mr-2" />
              {t('dashboard.alerts.overdue')}
            </h3>
            <button onClick={() => navigate('/invoices')} className="text-xs text-red-600 dark:text-red-400 hover:underline">
              {t('common.view')}
            </button>
          </div>
          <div className="space-y-3">
            {overdueInvoices.map(inv => (
              <div key={inv.id} className="flex justify-between items-center text-sm bg-white dark:bg-gray-800 p-2 rounded border border-red-100 dark:border-red-900/30">
                <div className="truncate pr-2">
                  <div className="font-medium text-gray-800 dark:text-gray-200">{inv.customerName}</div>
                  <div className="text-xs text-red-500">Due: {new Date(inv.dueDate).toLocaleDateString()}</div>
                </div>
                <div className="font-mono font-bold text-red-700 dark:text-red-400 whitespace-nowrap">
                  {formatCurrency(inv.total)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Low Stock */}
      {lowStockItems.length > 0 && (
        <div className="bg-yellow-50 dark:bg-yellow-900/10 border border-yellow-200 dark:border-yellow-800 rounded-xl p-5 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-bold text-yellow-800 dark:text-yellow-300 flex items-center">
              <Icon name="cube" className="w-5 h-5 mr-2" />
              {t('dashboard.alerts.low_stock')}
            </h3>
            <button onClick={() => navigate('/inventory')} className="text-xs text-yellow-600 dark:text-yellow-400 hover:underline">
              {t('common.view')}
            </button>
          </div>
          <div className="space-y-3">
            {lowStockItems.map(item => (
              <div key={item.id} className="flex justify-between items-center text-sm bg-white dark:bg-gray-800 p-2 rounded border border-yellow-100 dark:border-yellow-900/30">
                <div className="truncate pr-2">
                  <div className="font-medium text-gray-800 dark:text-gray-200">{item.name}</div>
                  <div className="text-xs text-gray-500">{item.sku}</div>
                </div>
                <div className="font-bold text-yellow-700 dark:text-yellow-400 whitespace-nowrap bg-yellow-100 dark:bg-yellow-900/50 px-2 py-0.5 rounded text-xs">
                  {item.quantity} {item.unit}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Budget Alerts */}
      {budgetAlerts.length > 0 && (
        <div className="bg-orange-50 dark:bg-orange-900/10 border border-orange-200 dark:border-orange-800 rounded-xl p-5 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-bold text-orange-800 dark:text-orange-300 flex items-center">
              <Icon name="target" className="w-5 h-5 mr-2" />
              {t('dashboard.alerts.budget')}
            </h3>
            <button onClick={() => navigate('/planning')} className="text-xs text-orange-600 dark:text-orange-400 hover:underline">
              {t('common.view')}
            </button>
          </div>
          <div className="space-y-3">
            {budgetAlerts.map((alert, idx) => (
              <div key={idx} className="bg-white dark:bg-gray-800 p-2 rounded border border-orange-100 dark:border-orange-900/30">
                <div className="flex justify-between text-sm mb-1">
                  <span className="font-medium text-gray-800 dark:text-gray-200">{alert.name}</span>
                  <span className="text-orange-600 font-bold">{alert.percent.toFixed(0)}%</span>
                </div>
                <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-1.5">
                  <div 
                    className="h-1.5 rounded-full bg-red-500" 
                    style={{ width: `${Math.min(alert.percent, 100)}%` }} 
                  />
                </div>
                <div className="text-xs text-right text-gray-500 mt-1">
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