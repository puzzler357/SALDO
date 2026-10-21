import React, { useMemo, useState, useEffect } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend, AreaChart, Area, XAxis, YAxis, CartesianGrid, BarChart, Bar } from 'recharts';
import { StatCard } from './components/StatCard';
import { ActionableWidgets } from './components/ActionableWidgets';
import { KPIMetric, InventoryItem } from '../../types';
import { COLORS } from '../../constants';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatCurrency } from '../../utils/formatters';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../components/Icons';
import { InventoryDB } from '../../db/helpers';
import { StatsSkeleton } from '../../components/Skeletons';
import { currentMonthKey, formatISODate, shiftMonthKey } from '../../utils/dates';

export const Dashboard: React.FC = () => {
  const { accounts, transactions, invoices, bills, warehouses, settings } = useAccounting();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Load Inventory from Dexie
  useEffect(() => {
    const loadInventory = async () => {
      try {
        const items = await InventoryDB.getAll();
        setInventoryItems(items);
      } catch (error) {
        console.error('[Dashboard] Failed to load inventory:', error);
      } finally {
        setIsLoading(false);
      }
    };
    loadInventory();
  }, []);

  // 1. Calculate Real KPIs
  const kpiData = useMemo(() => {
    const convertToBase = (amount: number, currency: string | undefined) => {
      if (!currency || currency === 'TMT') return amount;
      const rate = settings.exchangeRates?.[currency] || 1;
      return amount * rate;
    };

    const totalAssets = accounts
      .filter(a => a.type === 'ASSET')
      .reduce((sum: number, a) => sum + convertToBase(a.balance, a.currency), 0);
      
    const totalRevenue = accounts
      .filter(a => a.type === 'REVENUE')
      .reduce((sum: number, a) => sum + convertToBase(a.balance, a.currency), 0);
      
    const totalExpenses = accounts
      .filter(a => a.type === 'EXPENSE')
      .reduce((sum: number, a) => sum + convertToBase(a.balance, a.currency), 0);
      
    const netProfit = totalRevenue - totalExpenses;

    return [
      { id: '1', label: t('reports.bs.total_assets'), value: totalAssets, currency: 'TMT', trend: 0, trendDirection: 'neutral' },
      { id: '2', label: t('reports.pl.revenue'), value: totalRevenue, currency: 'TMT', trend: 0, trendDirection: 'up' },
      { id: '3', label: t('reports.pl.net_profit'), value: netProfit, currency: 'TMT', trend: 0, trendDirection: 'up' },
      { id: '4', label: t('reports.pl.expense'), value: totalExpenses, currency: 'TMT', trend: 0, trendDirection: 'down' },
    ] as KPIMetric[];
  }, [accounts, t, settings.exchangeRates]);

  // 2. Inventory By Warehouse
  const inventoryByWarehouse = useMemo(() => {
    const map = new Map<string, number>();
    inventoryItems.forEach(item => {
      if (item.stockByLocation) {
        Object.entries(item.stockByLocation).forEach(([whId, qty]) => {
          const whName = warehouses.find(w => w.id === whId)?.name || 'Unknown';
          const val = Number(qty) * item.averageCost;
          map.set(whName, (map.get(whName) || 0) + val);
        });
      }
    });
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [inventoryItems, warehouses]);

  const WH_COLORS = ['#8884d8', '#82ca9d', '#ffc658', '#ff7300', '#0088FE'];
  const chartAxisColor = 'var(--text-tertiary)';
  const chartGridColor = 'var(--border-subtle)';
  const chartTooltipStyle = {
    backgroundColor: 'var(--surface-elevated)',
    border: '1px solid var(--border-strong)',
    borderRadius: '8px',
    color: 'var(--text-[var(--iris)])',
    fontSize: '12px',
  } as const;

  // 3. Real Revenue History
  const revenueHistory = useMemo(() => {
    // Шесть последних месяцев по календарю. Раньше месяцы получались через
    // setMonth от «сегодня»: 31-го числа он перескакивал короткие месяцы
    // (31.12 давало июль, август, октябрь, октябрь, декабрь, декабрь), а
    // проводки будущих дат выталкивали текущие месяцы с графика.
    const historyMap = new Map<string, { revenue: number, expenses: number }>();
    const getMonthKey = (dateStr: string) => dateStr.substring(0, 7);
    const thisMonth = currentMonthKey();

    for (let i = 5; i >= 0; i--) {
        historyMap.set(shiftMonthKey(thisMonth, -i), { revenue: 0, expenses: 0 });
    }

    transactions.forEach(tx => {
      if (tx.status === 'VOID' || tx.status === 'VOIDED') return;
      const entry = historyMap.get(getMonthKey(tx.date));
      if (!entry) return;
      const debitAcc = accounts.find(a => a.id === tx.debitAccountId);
      const creditAcc = accounts.find(a => a.id === tx.creditAccountId);

      if (creditAcc?.type === 'REVENUE') entry.revenue += tx.amount;
      if (debitAcc?.type === 'EXPENSE') entry.expenses += tx.amount;
    });

    return Array.from(historyMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([key, val]) => {
         const [year, month] = key.split('-');
         const monthName = new Date(parseInt(year), parseInt(month) - 1).toLocaleString('default', { month: 'short' });
         return { month: monthName, revenue: val.revenue, expenses: val.expenses };
      });
  }, [transactions, accounts]);

  // 4. Cash Flow Health
  const { cashFlowData, totalReceivables, totalPayables, unpaidInvoicesCount, unpaidBillsCount } = useMemo(() => {
    const unpaidInvoices = invoices.filter(inv => inv.status === 'POSTED');
    const receivables = unpaidInvoices.reduce((sum, inv) => sum + inv.total, 0);
    
    const unpaidBills = bills.filter(b => b.status === 'POSTED');
    const payables = unpaidBills.reduce((sum, b) => sum + b.total, 0);

    return {
      cashFlowData: [
        { name: t('dashboard.receivables'), value: receivables, fill: '#43A047' },
        { name: t('dashboard.payables'), value: payables, fill: '#E53935' }
      ],
      totalReceivables: receivables,
      totalPayables: payables,
      unpaidInvoicesCount: unpaidInvoices.length,
      unpaidBillsCount: unpaidBills.length
    };
  }, [invoices, bills, t]);

  // 5. Recent Transactions
  const recentTransactions = [...transactions].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 5);

  if (isLoading) {
    return (
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex justify-between items-center">
          <div className="h-8 w-48 bg-[var(--border-hair)] rounded animate-pulse" />
          <div className="h-6 w-32 bg-[var(--border-hair)] rounded animate-pulse" />
        </div>
        <StatsSkeleton count={4} />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-80 bg-[var(--border-hair)] rounded-xl animate-pulse" />
          <div className="h-80 bg-[var(--border-hair)] rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-6 space-x-0 max-w-[100vw] overflow-x-hidden pb-20">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-2">
        <h1 className="text-2xl font-bold text-[var(--text-1)]">{t('nav.dashboard')}</h1>
        <div className="text-sm text-[var(--text-2)] flex flex-col items-end">
          <span>{t('dashboard.updated')}: {new Date().toLocaleDateString()}</span>
          <span className="text-xs opacity-75">{t('dashboard.transactions_count')}: {transactions.length}</span>
        </div>
      </div>

      {/* Actionable Alerts */}
      <ActionableWidgets 
        invoices={invoices} 
        inventory={inventoryItems} 
        accounts={accounts} 
        transactions={transactions} 
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiData.map(metric => <StatCard key={metric.id} metric={metric} />)}
      </div>

      {/* Quick Status Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-2">
        {/* Receivables Alert */}
        <div 
          onClick={() => navigate('/invoices')}
          className="bg-[color:var(--mint)]/12 border border-[color:var(--mint)]/35 dark:border-[color:var(--mint)]/40 rounded-xl p-4 flex items-center justify-between cursor-pointer hover:shadow-md transition-shadow"
        >
          <div>
            <div className="text-xs font-bold text-[var(--mint)] uppercase tracking-wide">{t('dashboard.receivables')}</div>
            <div className="text-xl font-bold text-[var(--mint)] font-mono mt-1">
              {formatCurrency(totalReceivables)}
            </div>
            <div className="text-xs text-[var(--mint)] mt-1">{unpaidInvoicesCount}</div>
          </div>
          <Icon name="arrowRight" className="w-5 h-5 text-[var(--mint)] transform -rotate-45" />
        </div>

        {/* Payables Alert */}
        <div 
          onClick={() => navigate('/purchases')}
          className="bg-[color:var(--coral)]/12 border border-[color:var(--coral)]/35 dark:border-[color:var(--coral)]/40 rounded-xl p-4 flex items-center justify-between cursor-pointer hover:shadow-md transition-shadow"
        >
          <div>
            <div className="text-xs font-bold text-[var(--coral)] uppercase tracking-wide">{t('dashboard.payables')}</div>
            <div className="text-xl font-bold text-[var(--coral)] font-mono mt-1">
              {formatCurrency(totalPayables)}
            </div>
            <div className="text-xs text-[var(--coral)] mt-1">{unpaidBillsCount}</div>
          </div>
          <Icon name="arrowRight" className="w-5 h-5 text-[var(--coral)] transform rotate-45" />
        </div>

        {/* Net Cash Forecast */}
        <div className="bg-[color:var(--iris)]/12 border border-[color:var(--iris)]/35 dark:border-[color:var(--iris)]/40 rounded-xl p-4 flex flex-col justify-center">
          <div className="text-xs font-bold text-[var(--iris)] uppercase tracking-wide">{t('dashboard.net_forecast')}</div>
          <div className={`text-xl font-bold font-mono mt-1 ${totalReceivables - totalPayables >= 0 ? 'text-[var(--iris)]' : 'text-[var(--coral)]'}`}>
            {formatCurrency(totalReceivables - totalPayables)}
          </div>
          <div className="text-xs text-[var(--iris)] mt-1">AR - AP</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-4">
        {/* Revenue Dynamics (Area) */}
        <div className="lg:col-span-2 bg-[var(--bg-surface)] p-6 rounded-xl border border-[var(--border-hair)] shadow-sm overflow-hidden">
          <h3 className="text-lg font-semibold text-[var(--text-1)] mb-6">{t('dashboard.financial_dynamics')}</h3>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height={250} debounce={1}>
              <AreaChart data={revenueHistory} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={COLORS.primary} stopOpacity={0.8}/>
                    <stop offset="95%" stopColor={COLORS.primary} stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorExp" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={COLORS.accent} stopOpacity={0.8}/>
                    <stop offset="95%" stopColor={COLORS.accent} stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <XAxis dataKey="month" stroke={chartAxisColor} tick={{fontSize: 12}} />
                <YAxis stroke={chartAxisColor} tickFormatter={(value) => `${value / 1000}k`} tick={{fontSize: 12}} />
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} opacity={0.5} />
                <Tooltip contentStyle={chartTooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area type="monotone" dataKey="revenue" name={t('reports.pl.revenue')} stroke={COLORS.primary} fillOpacity={1} fill="url(#colorRev)" />
                <Area type="monotone" dataKey="expenses" name={t('reports.pl.expense')} stroke={COLORS.accent} fillOpacity={1} fill="url(#colorExp)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Inventory Warehouse Structure (Pie) */}
        <div className="lg:col-span-1 bg-[var(--bg-surface)] p-6 rounded-xl border border-[var(--border-hair)] shadow-sm flex flex-col">
          <h3 className="text-lg font-semibold text-[var(--text-1)] mb-2">{t('dashboard.inventory_structure')}</h3>
          <div className="h-[250px] w-full">
            {inventoryByWarehouse.length > 0 ? (
              <ResponsiveContainer width="100%" height={250} debounce={1}>
                <PieChart>
                  <Pie
                    data={inventoryByWarehouse}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {inventoryByWarehouse.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={WH_COLORS[index % WH_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={chartTooltipStyle}
                    formatter={(value: number) => formatCurrency(value)}
                  />
                  <Legend verticalAlign="bottom" height={36} wrapperStyle={{fontSize: '11px'}}/>
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-[var(--text-2)] text-sm">No data</div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-4">
        {/* AR vs AP Chart (Bar) */}
        <div className="lg:col-span-1 bg-[var(--bg-surface)] p-6 rounded-xl border border-[var(--border-hair)] shadow-sm flex flex-col">
          <h3 className="text-lg font-semibold text-[var(--text-1)] mb-2">{t('dashboard.cash_health')}</h3>
          <div className="h-[250px] w-full">
             <ResponsiveContainer width="100%" height={250} debounce={1}>
               <BarChart data={cashFlowData} margin={{top: 20, right: 30, left: 0, bottom: 5}}>
                 <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} opacity={0.45} />
                 <XAxis dataKey="name" tick={{fontSize: 10}} stroke={chartAxisColor} />
                 <YAxis stroke={chartAxisColor} tick={{fontSize: 10}} tickFormatter={(val) => `${val/1000}k`} />
                 <Tooltip cursor={{fill: 'transparent'}} contentStyle={chartTooltipStyle} formatter={(val: number) => formatCurrency(val)} />
                 <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {cashFlowData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.fill} />
                    ))}
                 </Bar>
               </BarChart>
             </ResponsiveContainer>
          </div>
        </div>

        {/* Recent Transactions (Table) */}
        <div className="lg:col-span-2 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] shadow-sm overflow-hidden">
          <div className="p-6 border-b border-[var(--border-hair)] flex justify-between items-center">
            <h3 className="text-lg font-semibold text-[var(--text-1)]">{t('dashboard.recent_tx')}</h3>
            <button onClick={() => navigate('/accounting')} className="text-sm text-[var(--iris)] hover:underline">{t('dashboard.all_tx')}</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <tbody className="divide-y divide-[var(--border-hair)]">
                {recentTransactions.map(tx => (
                  <tr key={tx.id} className="hover:bg-[var(--bg-sunken)]/30 transition-colors">
                    <td className="py-3 px-6 text-sm text-[var(--text-1)] w-32">{formatISODate(tx.date)}</td>
                    <td className="py-3 px-6 text-sm text-[var(--text-1)]">
                      <div className="font-medium">{tx.description}</div>
                      <div className="text-xs text-[var(--text-2)]">{tx.debitAccountName || 'Dr'} → {tx.creditAccountName || 'Cr'}</div>
                    </td>
                    <td className="py-3 px-6 text-right text-sm font-mono font-bold text-[var(--text-1)]">
                      {formatCurrency(tx.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};