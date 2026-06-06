import React, { useMemo } from 'react';
import { Project, Transaction, Account } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { 
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, 
  PieChart, Pie, Cell, Legend
} from 'recharts';
import { COLORS } from '../../../constants';
import { useLanguage } from '../../../context/LanguageContext';

interface ProjectAnalyticsProps {
  project: Project;
  transactions: Transaction[];
  accounts: Account[];
}

export const ProjectAnalytics: React.FC<ProjectAnalyticsProps> = ({ project, transactions, accounts }) => {
  const { t } = useLanguage();
  
  // 1. Агрегация данных
  const stats = useMemo(() => {
    let revenue = 0;
    let expense = 0;
    const expenseByCategory: Record<string, number> = {};
    const monthlyTrend: Record<string, { revenue: number, expense: number }> = {};

    transactions.forEach(tx => {
      if (tx.status === 'VOID' || tx.status === 'VOIDED') return;

      const dateKey = tx.date.substring(0, 7); // YYYY-MM
      if (!monthlyTrend[dateKey]) monthlyTrend[dateKey] = { revenue: 0, expense: 0 };

      const debitAcc = accounts.find(a => a.id === tx.debitAccountId);
      const creditAcc = accounts.find(a => a.id === tx.creditAccountId);

      // Доход
      if (creditAcc?.type === 'REVENUE') {
        revenue += tx.amount;
        monthlyTrend[dateKey].revenue += tx.amount;
      }

      // Расход
      if (debitAcc?.type === 'EXPENSE') {
        expense += tx.amount;
        monthlyTrend[dateKey].expense += tx.amount;
        
        const category = debitAcc.name.split(' ')[0];
        expenseByCategory[category] = (expenseByCategory[category] || 0) + tx.amount;
      }
    });

    const trendData = Object.entries(monthlyTrend)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, val]) => ({
        name: date,
        ...val,
        profit: val.revenue - val.expense
      }));

    const pieData = Object.entries(expenseByCategory)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    return { revenue, expense, margin: revenue - expense, trendData, pieData };
  }, [project, transactions, accounts]);

  const budgetUsage = project.budget && project.budget > 0 
    ? (stats.expense / project.budget) * 100 
    : 0;

  const PIE_COLORS = [COLORS.primary, COLORS.secondary, COLORS.accent, '#8884d8', '#82ca9d'];

  return (
    <div className="space-y-6 animate-fade-in-up">
      
      {/* KPI Карточки */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
          <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold mb-1">{t('projects.kpi.revenue')}</div>
          <div className="text-2xl font-bold text-[var(--mint)] font-mono">{formatCurrency(stats.revenue)}</div>
        </div>
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
          <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold mb-1">{t('projects.kpi.expenses')}</div>
          <div className="text-2xl font-bold text-[var(--coral)] font-mono">{formatCurrency(stats.expense)}</div>
        </div>
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
          <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold mb-1">{t('projects.kpi.profit')}</div>
          <div className={`text-2xl font-bold font-mono ${stats.margin >= 0 ? 'text-[var(--iris)]' : 'text-[var(--amber)]'}`}>
            {formatCurrency(stats.margin)}
          </div>
        </div>
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
          <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold mb-1">{t('projects.budget')} ({formatCurrency(project.budget || 0)})</div>
          <div className="flex items-end justify-between">
            <div className="text-2xl font-bold text-light-text dark:text-dark-text font-mono">
              {budgetUsage.toFixed(1)}%
            </div>
            <div className={`text-xs font-bold px-2 py-1 rounded ${budgetUsage > 100 ? 'bg-[color:var(--coral)]/15 text-[var(--coral)]' : 'bg-[color:var(--mint)]/15 text-[var(--mint)]'}`}>
              {budgetUsage > 100 ? t('projects.kpi.budget_over') : t('projects.kpi.budget_ok')}
            </div>
          </div>
          <div className="w-full bg-light-hover dark:bg-dark-hover rounded-full h-1.5 mt-2">
            <div 
              className={`h-1.5 rounded-full ${budgetUsage > 100 ? 'bg-[color:var(--coral)]' : 'bg-[color:var(--mint)]'}`} 
              style={{ width: `${Math.min(budgetUsage, 100)}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Динамика */}
        <div className="lg:col-span-2 bg-light-card dark:bg-dark-card p-6 rounded-xl border border-light-border dark:border-dark-border shadow-sm h-96">
          <h3 className="font-bold text-lg mb-4 text-light-text dark:text-dark-text">{t('projects.chart.trend')}</h3>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={stats.trendData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={COLORS.primary} stopOpacity={0.3}/>
                  <stop offset="95%" stopColor={COLORS.primary} stopOpacity={0}/>
                </linearGradient>
                <linearGradient id="colorExp" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={COLORS.accent} stopOpacity={0.3}/>
                  <stop offset="95%" stopColor={COLORS.accent} stopOpacity={0}/>
                </linearGradient>
              </defs>
              <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={12} />
              <YAxis stroke="var(--text-secondary)" fontSize={12} tickFormatter={(val) => `${val/1000}k`} />
              <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
              <Tooltip 
                contentStyle={{ backgroundColor: 'var(--surface)', border: 'none', borderRadius: '8px', color: 'var(--text-primary)' }}
                formatter={(val: number) => formatCurrency(val)}
              />
              <Legend />
              <Area type="monotone" dataKey="revenue" name={t('projects.kpi.revenue')} stroke={COLORS.primary} fillOpacity={1} fill="url(#colorRev)" />
              <Area type="monotone" dataKey="expense" name={t('projects.kpi.expenses')} stroke={COLORS.accent} fillOpacity={1} fill="url(#colorExp)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Структура Расходов */}
        <div className="bg-light-card dark:bg-dark-card p-6 rounded-xl border border-light-border dark:border-dark-border shadow-sm h-96 flex flex-col">
          <h3 className="font-bold text-lg mb-4 text-light-text dark:text-dark-text">{t('projects.chart.structure')}</h3>
          {stats.pieData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {stats.pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val: number) => formatCurrency(val)} />
                <Legend layout="vertical" verticalAlign="bottom" align="center" wrapperStyle={{ fontSize: '12px' }}/>
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex-1 flex items-center justify-center text-light-textSec dark:text-dark-textSec text-sm">
              {t('common.no_items')}
            </div>
          )}
        </div>
      </div>

      <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
        <h4 className="font-bold text-sm text-light-text dark:text-dark-text mb-2">{t('projects.section.efficiency')}</h4>
        <div className="flex justify-between text-sm">
          <span className="text-light-textSec dark:text-dark-textSec">{t('projects.metric.roi')}:</span>
          <span className={`font-mono font-bold ${stats.expense > 0 ? (stats.margin > 0 ? 'text-[var(--mint)]' : 'text-[var(--coral)]') : 'text-light-textSec dark:text-dark-textSec'}`}>
            {stats.expense > 0 ? ((stats.revenue - stats.expense) / stats.expense * 100).toFixed(1) : 0}%
          </span>
        </div>
        <div className="flex justify-between text-sm mt-1">
          <span className="text-light-textSec dark:text-dark-textSec">{t('projects.metric.avg_expense')}:</span>
          <span className="font-mono text-light-text dark:text-dark-text">
            {stats.trendData.length > 0 
              ? formatCurrency(stats.expense / stats.trendData.length) 
              : formatCurrency(0)}
          </span>
        </div>
      </div>

    </div>
  );
};