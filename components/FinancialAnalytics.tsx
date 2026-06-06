import React, { useMemo, useState } from 'react';
import { useAccounting } from '../context/AccountingContext';
import { useLanguage } from '../context/LanguageContext';
import {
  ChartContainer,
  LineChartComponent,
  BarChartComponent,
  AreaChartComponent,
  PieChartComponent,
  KPICard,
  COLORS,
} from './Charts';
import { Icon } from './Icons';
import { formatCurrency } from '../utils/formatters';

type Period = 'week' | 'month' | 'quarter' | 'year';

interface DateRangeFilter {
  startDate: string;
  endDate: string;
  period: Period;
}

export const FinancialAnalytics: React.FC = () => {
  const { transactions, accounts } = useAccounting();
  const { t } = useLanguage();
  const [dateRange, setDateRange] = useState<DateRangeFilter>({
    startDate: new Date(new Date().getFullYear(), 0, 1).toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0],
    period: 'month',
  });

  // Calculate financial metrics
  const metrics = useMemo(() => {
    const filtered = transactions.filter((t) => {
      const date = new Date(t.date);
      return date >= new Date(dateRange.startDate) && date <= new Date(dateRange.endDate);
    });

    // Revenue (credit to income accounts)
    const revenue = filtered
      .filter((t) => {
        const account = accounts.find((a) => a.id === t.creditAccountId);
        return account?.type === 'REVENUE';
      })
      .reduce((sum, t) => sum + t.amount, 0);

    // Expenses (debit to expense accounts)
    const expenses = filtered
      .filter((t) => {
        const account = accounts.find((a) => a.id === t.debitAccountId);
        return account?.type === 'EXPENSE';
      })
      .reduce((sum, t) => sum + t.amount, 0);

    // Profit
    const profit = revenue - expenses;
    const profitMargin = revenue > 0 ? (profit / revenue) * 100 : 0;

    // Assets total
    const assets = accounts
      .filter((a) => a.type === 'ASSET')
      .reduce((sum, a) => sum + a.balance, 0);

    // Liabilities total
    const liabilities = accounts
      .filter((a) => a.type === 'LIABILITY')
      .reduce((sum, a) => sum + a.balance, 0);

    // Equity
    const equity = assets - liabilities;

    return {
      revenue,
      expenses,
      profit,
      profitMargin,
      assets,
      liabilities,
      equity,
    };
  }, [transactions, accounts, dateRange]);

  // Revenue vs Expenses over time
  const revenueExpensesData = useMemo(() => {
    const monthlyData = new Map<string, { revenue: number; expenses: number }>();

    transactions
      .filter((t) => {
        const date = new Date(t.date);
        return date >= new Date(dateRange.startDate) && date <= new Date(dateRange.endDate);
      })
      .forEach((t) => {
        const date = new Date(t.date);
        const key =
          dateRange.period === 'week'
            ? `Week ${Math.ceil(date.getDate() / 7)}`
            : dateRange.period === 'month'
            ? date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
            : dateRange.period === 'quarter'
            ? `Q${Math.ceil((date.getMonth() + 1) / 3)} ${date.getFullYear()}`
            : date.getFullYear().toString();

        if (!monthlyData.has(key)) {
          monthlyData.set(key, { revenue: 0, expenses: 0 });
        }

        const data = monthlyData.get(key)!;
        const creditAccount = accounts.find((a) => a.id === t.creditAccountId);
        const debitAccount = accounts.find((a) => a.id === t.debitAccountId);

        if (creditAccount?.type === 'REVENUE') {
          data.revenue += t.amount;
        }
        if (debitAccount?.type === 'EXPENSE') {
          data.expenses += t.amount;
        }
      });

    return Array.from(monthlyData.entries())
      .map(([name, data]) => ({
        name,
        [t('revenue')]: data.revenue,
        [t('expenses')]: data.expenses,
        [t('profit')]: data.revenue - data.expenses,
      }))
      .slice(-12); // Last 12 periods
  }, [transactions, accounts, dateRange, t]);

  // Expenses by category
  const expensesByCategory = useMemo(() => {
    const categoryMap = new Map<string, number>();

    transactions
      .filter((t) => {
        const date = new Date(t.date);
        const account = accounts.find((a) => a.id === t.debitAccountId);
        return (
          account?.type === 'EXPENSE' &&
          date >= new Date(dateRange.startDate) &&
          date <= new Date(dateRange.endDate)
        );
      })
      .forEach((t) => {
        const account = accounts.find((a) => a.id === t.debitAccountId);
        const category = account?.name || 'Other';
        categoryMap.set(category, (categoryMap.get(category) || 0) + t.amount);
      });

    return Array.from(categoryMap.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10); // Top 10 categories
  }, [transactions, accounts, dateRange]);

  // Cash flow (monthly)
  const cashFlowData = useMemo(() => {
    const monthlyData = new Map<string, { inflow: number; outflow: number }>();

    transactions
      .filter((t) => {
        const date = new Date(t.date);
        return date >= new Date(dateRange.startDate) && date <= new Date(dateRange.endDate);
      })
      .forEach((t) => {
        const date = new Date(t.date);
        const key = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

        if (!monthlyData.has(key)) {
          monthlyData.set(key, { inflow: 0, outflow: 0 });
        }

        const data = monthlyData.get(key)!;
        const debitAccount = accounts.find((a) => a.id === t.debitAccountId);
        const creditAccount = accounts.find((a) => a.id === t.creditAccountId);

        // Cash inflow (credit to cash/bank accounts)
        if (creditAccount?.type === 'ASSET' && creditAccount.name.toLowerCase().includes('cash')) {
          data.inflow += t.amount;
        }
        // Cash outflow (debit from cash/bank accounts)
        if (debitAccount?.type === 'ASSET' && debitAccount.name.toLowerCase().includes('cash')) {
          data.outflow += t.amount;
        }
      });

    return Array.from(monthlyData.entries())
      .map(([name, data]) => ({
        name,
        [t('inflow')]: data.inflow,
        [t('outflow')]: data.outflow,
        [t('net')]: data.inflow - data.outflow,
      }))
      .slice(-12);
  }, [transactions, accounts, dateRange, t]);

  // Account balances (top 10 accounts)
  const topAccounts = useMemo(() => {
    return accounts
      .map((a) => ({
        name: a.name,
        value: Math.abs(a.balance),
        type: a.type,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  }, [accounts]);

  return (
    <div className="space-y-6">
      {/* Date Range Filter */}
      <div className="bg-white dark:bg-dark-card rounded-lg p-4 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1 text-light-textSec dark:text-dark-textSec">
              {t('startDate')}
            </label>
            <input
              type="date"
              value={dateRange.startDate}
              onChange={(e) =>
                setDateRange({ ...dateRange, startDate: e.target.value })
              }
              className="w-full px-3 py-2 border border-light-border dark:border-dark-border rounded-lg bg-white dark:bg-dark-surface text-light-text dark:text-dark-text outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1 text-light-textSec dark:text-dark-textSec">
              {t('endDate')}
            </label>
            <input
              type="date"
              value={dateRange.endDate}
              onChange={(e) =>
                setDateRange({ ...dateRange, endDate: e.target.value })
              }
              className="w-full px-3 py-2 border border-light-border dark:border-dark-border rounded-lg bg-white dark:bg-dark-surface text-light-text dark:text-dark-text outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1 text-light-textSec dark:text-dark-textSec">
              {t('period')}
            </label>
            <select
              value={dateRange.period}
              onChange={(e) =>
                setDateRange({ ...dateRange, period: e.target.value as Period })
              }
              className="w-full appearance-none px-3 py-2 border border-light-border dark:border-dark-border rounded-lg bg-white dark:bg-dark-surface text-light-text dark:text-dark-text outline-none"
            >
              <option value="week">{t('weekly')}</option>
              <option value="month">{t('monthly')}</option>
              <option value="quarter">{t('quarterly')}</option>
              <option value="year">{t('yearly')}</option>
            </select>
          </div>
          <div className="flex items-end">
            <button
              onClick={() => {
                setDateRange({
                  startDate: new Date(new Date().getFullYear(), 0, 1)
                    .toISOString()
                    .split('T')[0],
                  endDate: new Date().toISOString().split('T')[0],
                  period: 'month',
                });
              }}
              className="w-full px-4 py-2 bg-light-hover hover:bg-light-border dark:bg-dark-hover dark:hover:bg-dark-border dark:text-dark-text rounded-lg"
            >
              {t('reset')}
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          title={t('revenue')}
          value={metrics.revenue}
          currency
          color="success"
          icon={<Icon name="trending-up" size={24} />}
        />
        <KPICard
          title={t('expenses')}
          value={metrics.expenses}
          currency
          color="danger"
          icon={<Icon name="trending-down" size={24} />}
        />
        <KPICard
          title={t('profit')}
          value={metrics.profit}
          currency
          color={metrics.profit >= 0 ? 'success' : 'danger'}
          icon={<Icon name="dollar-sign" size={24} />}
          trend={metrics.profit >= 0 ? 'up' : 'down'}
          change={metrics.profitMargin}
        />
        <KPICard
          title={t('equity')}
          value={metrics.equity}
          currency
          color="primary"
          icon={<Icon name="briefcase" size={24} />}
        />
      </div>

      {/* Revenue vs Expenses Chart */}
      <ChartContainer title={t('revenueVsExpenses')}>
        <AreaChartComponent
          data={revenueExpensesData}
          areas={[
            { dataKey: t('revenue'), name: t('revenue'), color: COLORS.success },
            { dataKey: t('expenses'), name: t('expenses'), color: COLORS.danger },
          ]}
          currency
        />
      </ChartContainer>

      {/* Profit Trend */}
      <ChartContainer title={t('profitTrend')}>
        <LineChartComponent
          data={revenueExpensesData}
          lines={[{ dataKey: t('profit'), name: t('profit'), color: COLORS.primary }]}
          currency
        />
      </ChartContainer>

      {/* Two columns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Expenses by Category */}
        <ChartContainer title={t('expensesByCategory')}>
          <PieChartComponent data={expensesByCategory} currency innerRadius={50} />
        </ChartContainer>

        {/* Top Accounts */}
        <ChartContainer title={t('topAccounts')}>
          <BarChartComponent
            data={topAccounts}
            bars={[{ dataKey: 'value', name: t('balance'), color: COLORS.primary }]}
            currency
          />
        </ChartContainer>
      </div>

      {/* Cash Flow */}
      <ChartContainer title={t('cashFlow')}>
        <BarChartComponent
          data={cashFlowData}
          bars={[
            { dataKey: t('inflow'), name: t('inflow'), color: COLORS.success },
            { dataKey: t('outflow'), name: t('outflow'), color: COLORS.danger },
          ]}
          currency
        />
      </ChartContainer>
    </div>
  );
};

