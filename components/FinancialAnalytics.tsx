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
import { isoWeekKey, monthKey, parseISODate, startOfYear, todayISO } from '../utils/dates';
import type { Transaction } from '../types';

type Period = 'week' | 'month' | 'quarter' | 'year';

interface DateRangeFilter {
  startDate: string;
  endDate: string;
  period: Period;
}

/**
 * Ключ группы (сортируется по времени) и подпись к нему. Неделя — по ISO
 * вместе с годом: раньше «Week 1» объединяла первые недели всех месяцев и лет.
 */
const periodKey = (date: string, period: Period): { key: string; label: string } => {
  const year = date.slice(0, 4);
  switch (period) {
    case 'week': {
      const key = isoWeekKey(date);
      return { key, label: key.replace('-W', ' W') };
    }
    case 'month':
      return {
        key: monthKey(date),
        label: parseISODate(`${monthKey(date)}-01`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
      };
    case 'quarter': {
      const quarter = Math.ceil(Number(date.slice(5, 7)) / 3);
      return { key: `${year}-Q${quarter}`, label: `Q${quarter} ${year}` };
    }
    default:
      return { key: year, label: year };
  }
};

export const FinancialAnalytics: React.FC = () => {
  const { transactions, accounts } = useAccounting();
  const { t } = useLanguage();
  // С 1 января по местному календарю. Раньше местная полночь 1 января шла через
  // toISOString и превращалась в 31 декабря прошлого года.
  const [dateRange, setDateRange] = useState<DateRangeFilter>({
    startDate: startOfYear(),
    endDate: todayISO(),
    period: 'month',
  });

  /** Действующая проводка в выбранном периоде; даты сравниваются как строки. */
  const inRange = (tx: Transaction) =>
    tx.status !== 'VOID' && tx.status !== 'VOIDED' &&
    tx.date >= dateRange.startDate && tx.date <= dateRange.endDate;

  // Calculate financial metrics
  const metrics = useMemo(() => {
    const filtered = transactions.filter(inRange);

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
    const monthlyData = new Map<string, { label: string; revenue: number; expenses: number }>();

    transactions
      .filter(inRange)
      .forEach((t) => {
        const { key, label } = periodKey(t.date, dateRange.period);

        if (!monthlyData.has(key)) {
          monthlyData.set(key, { label, revenue: 0, expenses: 0 });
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
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, data]) => ({
        name: data.label,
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
        const account = accounts.find((a) => a.id === t.debitAccountId);
        return account?.type === 'EXPENSE' && inRange(t);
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
    const monthlyData = new Map<string, { label: string; inflow: number; outflow: number }>();

    transactions
      .filter(inRange)
      .forEach((t) => {
        const { key, label } = periodKey(t.date, 'month');

        if (!monthlyData.has(key)) {
          monthlyData.set(key, { label, inflow: 0, outflow: 0 });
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
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, data]) => ({
        name: data.label,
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
      <div className="bg-[var(--bg-surface)] rounded-lg p-4 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1 text-[var(--text-2)] ">
              {t('startDate')}
            </label>
            <input
              type="date"
              value={dateRange.startDate}
              onChange={(e) =>
                setDateRange({ ...dateRange, startDate: e.target.value })
              }
              className="w-full px-3 py-2 border border-[var(--border-hair)]  rounded-lg bg-[var(--bg-sunken)] text-[var(--text-1)] outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1 text-[var(--text-2)] ">
              {t('endDate')}
            </label>
            <input
              type="date"
              value={dateRange.endDate}
              onChange={(e) =>
                setDateRange({ ...dateRange, endDate: e.target.value })
              }
              className="w-full px-3 py-2 border border-[var(--border-hair)]  rounded-lg bg-[var(--bg-sunken)] text-[var(--text-1)] outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1 text-[var(--text-2)] ">
              {t('period')}
            </label>
            <select
              value={dateRange.period}
              onChange={(e) =>
                setDateRange({ ...dateRange, period: e.target.value as Period })
              }
              className="w-full appearance-none px-3 py-2 border border-[var(--border-hair)]  rounded-lg bg-[var(--bg-sunken)] text-[var(--text-1)] outline-none"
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
                  startDate: startOfYear(),
                  endDate: todayISO(),
                  period: 'month',
                });
              }}
              className="w-full px-4 py-2 bg-[var(--bg-sunken)] hover:bg-[var(--border-hair)]  dark:hover:bg-dark-border  rounded-lg"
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

