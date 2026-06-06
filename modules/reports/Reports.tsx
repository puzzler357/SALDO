import React, { useState, useMemo, useEffect } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatCurrency } from '../../utils/formatters';
import { Icon } from '../../components/Icons';
import { exportToExcel } from '../../utils/excel';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, 
  PieChart, Pie, Cell
} from 'recharts';
import { COLORS } from '../../constants';
import { Employee, InventoryItem } from '../../types';
import { ABCAnalysis } from './components/ABCAnalysis';
import { EmployeesDB, InventoryDB } from '../../db/helpers';
import { TableSkeleton } from '../../components/Skeletons';
import { useDockTaskIntent } from '../../hooks/useDockTaskIntent';
import { useTaskIntentLabel } from '../../hooks/useTaskIntentLabel';
import { useTransientTaskCue } from '../../hooks/useTransientTaskCue';
import { TaskCueChip } from '../../components/layout/TaskCueChip';
import { ALL_TASKS_INTENT } from '../../utils/taskIntents';

type ReportTab = 'trial' | 'pl' | 'bs' | 'cf' | 'aging' | 'tax' | 'payroll' | 'abc';
type ViewMode = 'table' | 'chart';

export const Reports: React.FC = () => {
  const taskIntent = useDockTaskIntent();
  const taskHintLabel = useTaskIntentLabel(taskIntent);
  const { accounts, transactions, settings, invoices, bills } = useAccounting();
  const { t } = useLanguage();
  
  const [activeTab, setActiveTab] = useState<ReportTab>('bs');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [startDate, setStartDate] = useState(() => {
    const date = new Date();
    date.setDate(1); 
    return date.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const {
    isVisible: showTaskHint,
    isExiting: isTaskHintExiting,
    trigger: triggerTaskHint,
  } = useTransientTaskCue({ visibleMs: 5000, exitLeadMs: 300 });

  useEffect(() => {
    if (taskIntent === ALL_TASKS_INTENT) {
      setActiveTab('aging');
      triggerTaskHint();
    }
  }, [taskIntent, triggerTaskHint]);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [dbEmployees, dbInventory] = await Promise.all([
          EmployeesDB.getAll(),
          InventoryDB.getAll()
        ]);
        setEmployees(dbEmployees);
        setInventory(dbInventory);
      } catch (error) {
        console.error('[Reports] Failed to load data:', error);
      } finally {
        setIsLoading(false);
      }
    };
    loadData();
  }, []);

  const convertToBase = (amount: number, currency: string | undefined) => {
    if (!currency || currency === 'TMT') return amount;
    const rate = settings.exchangeRates?.[currency] || 1;
    return amount * rate;
  };

  const periodTransactions = useMemo(() => {
    return transactions.filter(tx => {
      const dateMatch = tx.date >= startDate && tx.date <= endDate;
      const projectMatch = selectedProjectId ? tx.projectId === selectedProjectId : true;
      const valid = tx.status !== 'VOID' && tx.status !== 'VOIDED';
      return dateMatch && projectMatch && valid;
    });
  }, [transactions, startDate, endDate, selectedProjectId]);

  const turnoverData = useMemo(() => {
    return accounts.map(acc => {
      const debitTurnover = periodTransactions
        .filter(tx => tx.debitAccountId === acc.id)
        .reduce((sum, tx) => sum + tx.amount, 0);

      const creditTurnover = periodTransactions
        .filter(tx => tx.creditAccountId === acc.id)
        .reduce((sum, tx) => sum + tx.amount, 0);

      return { 
        ...acc, 
        debitTurnover, 
        creditTurnover, 
        netMovement: debitTurnover - creditTurnover 
      };
    });
  }, [accounts, periodTransactions]);

  const balanceSheetData = useMemo(() => {
    const futureTransactions = transactions.filter(tx => 
      tx.date > endDate && 
      tx.status !== 'VOID' && 
      tx.status !== 'VOIDED'
    );

    return accounts.map(acc => {
      let balanceAtDate = acc.balance;

      futureTransactions.forEach(tx => {
        const txRate = tx.exchangeRate || 1;
        const accCurrency = acc.currency || 'TMT';
        
        let txAmountInAcc = tx.amount; 
        if (accCurrency !== 'TMT') {
           txAmountInAcc = tx.amount / txRate;
        }

        const isNaturalDebit = ['ASSET', 'EXPENSE'].includes(acc.type);
        
        if (tx.debitAccountId === acc.id) {
           if (isNaturalDebit) balanceAtDate -= txAmountInAcc; 
           else balanceAtDate += txAmountInAcc; 
        }
        if (tx.creditAccountId === acc.id) {
           if (isNaturalDebit) balanceAtDate += txAmountInAcc; 
           else balanceAtDate -= txAmountInAcc; 
        }
      });

      const balanceInBase = convertToBase(balanceAtDate, acc.currency);

      return {
        ...acc,
        balanceAtDate, 
        balanceInBase 
      };
    });
  }, [accounts, transactions, endDate, settings.exchangeRates]);

  const financialData = useMemo(() => {
    const revenues = turnoverData.filter(a => a.type === 'REVENUE');
    const expenses = turnoverData.filter(a => a.type === 'EXPENSE');

    const totalRevenue = revenues.reduce((sum, a) => sum + (a.creditTurnover - a.debitTurnover), 0);
    const totalExpense = expenses.reduce((sum, a) => sum + (a.debitTurnover - a.creditTurnover), 0);
    const netProfit = totalRevenue - totalExpense;

    const assets = balanceSheetData.filter(a => a.type === 'ASSET');
    const liabilities = balanceSheetData.filter(a => a.type === 'LIABILITY');
    const equity = balanceSheetData.filter(a => a.type === 'EQUITY');

    const totalAssets = assets.reduce((sum, a) => sum + a.balanceInBase, 0);
    const totalLiabilities = liabilities.reduce((sum, a) => sum + a.balanceInBase, 0);
    const totalEquity = equity.reduce((sum, a) => sum + a.balanceInBase, 0);

    const retainedEarnings = totalAssets - (totalLiabilities + totalEquity);

    const cashAccounts = new Set(accounts.filter(a => 
      a.type === 'ASSET' && (a.code.startsWith('10') || a.name.toLowerCase().match(/kassa|bank|cash|касса|банк/))
    ).map(a => a.id));

    let cf = {
      operating: 0,
      investing: 0,
      financing: 0
    };

    periodTransactions.forEach(tx => {
      const isDebitCash = cashAccounts.has(tx.debitAccountId);
      const isCreditCash = cashAccounts.has(tx.creditAccountId);

      if (isDebitCash && isCreditCash) return;

      if (isDebitCash) {
        const otherAcc = accounts.find(a => a.id === tx.creditAccountId);
        if (!otherAcc) return;

        if (otherAcc.type === 'REVENUE' || otherAcc.type === 'LIABILITY' || otherAcc.code.startsWith('14') || otherAcc.code.startsWith('12')) {
           cf.operating += tx.amount;
        } else if (otherAcc.type === 'ASSET') {
           cf.investing += tx.amount;
        } else if (otherAcc.type === 'EQUITY') {
           cf.financing += tx.amount;
        } else {
           cf.operating += tx.amount;
        }
      } else if (isCreditCash) {
        const otherAcc = accounts.find(a => a.id === tx.debitAccountId);
        if (!otherAcc) return;

        if (otherAcc.type === 'EXPENSE' || otherAcc.code.startsWith('12') || otherAcc.code.startsWith('2') || otherAcc.code.startsWith('6')) {
           cf.operating -= tx.amount;
        } else if (otherAcc.type === 'ASSET') {
           cf.investing -= tx.amount;
        } else if (otherAcc.type === 'LIABILITY' || otherAcc.type === 'EQUITY') {
           cf.financing -= tx.amount;
        } else {
           cf.operating -= tx.amount;
        }
      }
    });

    return {
      pl: { revenues, expenses, totalRevenue, totalExpense, netProfit },
      bs: { assets, liabilities, equity, totalAssets, totalLiabilities, totalEquity, retainedEarnings },
      cf
    };
  }, [turnoverData, balanceSheetData, periodTransactions, accounts]);

  const agingData = useMemo(() => {
    const today = new Date();
    const getBucket = (dueDateStr: string) => {
      const diffTime = today.getTime() - new Date(dueDateStr).getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      
      if (diffDays <= 0) return 'current';
      if (diffDays <= 30) return 'd30';
      if (diffDays <= 60) return 'd60';
      if (diffDays <= 90) return 'd90';
      return 'd90plus';
    };

    const ar: Record<string, any> = {};
    invoices.filter(inv => inv.status === 'POSTED').forEach(inv => {
      const name = inv.customerName;
      if (!ar[name]) ar[name] = { name, total: 0, current: 0, d30: 0, d60: 0, d90: 0, d90plus: 0 };
      
      const bucket = getBucket(inv.dueDate);
      ar[name][bucket] += inv.total;
      ar[name].total += inv.total;
    });

    const ap: Record<string, any> = {};
    bills.filter(b => b.status === 'POSTED').forEach(bill => {
      const name = bill.supplierName;
      if (!ap[name]) ap[name] = { name, total: 0, current: 0, d30: 0, d60: 0, d90: 0, d90plus: 0 };
      
      const bucket = getBucket(bill.dueDate);
      ap[name][bucket] += bill.total;
      ap[name].total += bill.total;
    });

    return {
      ar: Object.values(ar).sort((a: any, b: any) => b.total - a.total),
      ap: Object.values(ap).sort((a: any, b: any) => b.total - a.total),
    };
  }, [invoices, bills]);

  const taxData = useMemo(() => {
    const periodInvoices = invoices.filter(inv => 
      inv.status !== 'VOID' && inv.status !== 'DRAFT' &&
      inv.date >= startDate && inv.date <= endDate
    );
    const periodBills = bills.filter(b => 
      b.status !== 'VOID' && b.status !== 'DRAFT' &&
      b.date >= startDate && b.date <= endDate
    );

    const outputTax = periodInvoices.reduce((sum, i) => sum + i.taxAmount, 0);
    const inputTax = periodBills.reduce((sum, b) => sum + (b.taxAmount || 0), 0);
    const netTax = outputTax - inputTax;

    return {
      outputTax,
      inputTax,
      netTax,
      totalSales: periodInvoices.reduce((sum, i) => sum + i.subtotal, 0),
      totalPurchases: periodBills.reduce((sum, b) => sum + (b.subtotal || b.total), 0)
    };
  }, [invoices, bills, startDate, endDate]);

  const payrollData = useMemo(() => {
    const payrollTx = periodTransactions.filter(tx => 
      tx.employeeId || (tx.reference?.startsWith('PAY-') && tx.description.toLowerCase().includes('зарплата'))
    );

    const monthlyStats: Record<string, number> = {};
    const employeeStats: Record<string, number> = {};

    payrollTx.forEach(tx => {
      const month = tx.date.substring(0, 7); 
      monthlyStats[month] = (monthlyStats[month] || 0) + tx.amount;

      let empName = 'Unknown';
      if (tx.employeeId) {
        const emp = employees.find(e => e.id === tx.employeeId);
        if (emp) empName = `${emp.firstName} ${emp.lastName}`;
      } else {
        empName = tx.description.replace('Зарплата: ', '').trim();
      }
      employeeStats[empName] = (employeeStats[empName] || 0) + tx.amount;
    });

    const monthlyChart = Object.entries(monthlyStats)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, amount]) => ({ name: month, value: amount }));

    const employeeChart = Object.entries(employeeStats)
      .sort((a, b) => b[1] - a[1])
      .map(([name, amount]) => ({ name, value: amount }));

    const totalPayroll = payrollTx.reduce((sum, tx) => sum + tx.amount, 0);

    return { monthlyChart, employeeChart, totalPayroll, txCount: payrollTx.length };
  }, [periodTransactions, employees]);

  const chartData = useMemo(() => {
    const expenseData = financialData.pl.expenses
      .map(e => ({ name: e.name, value: e.debitTurnover - e.creditTurnover }))
      .filter(e => e.value > 0)
      .sort((a, b) => b.value - a.value);
    
    const topExpenses = expenseData.slice(0, 5);
    const otherExpenses = expenseData.slice(5).reduce((sum, e) => sum + e.value, 0);
    if (otherExpenses > 0) topExpenses.push({ name: 'Other', value: otherExpenses });

    const plBarData = [
      { name: t('reports.pl.revenue'), value: financialData.pl.totalRevenue },
      { name: t('reports.pl.expense'), value: financialData.pl.totalExpense },
      { name: t('reports.pl.net_profit'), value: financialData.pl.netProfit }
    ];

    const assetData = financialData.bs.assets
      .map(a => ({ name: a.name, value: a.balanceInBase }))
      .filter(a => a.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);

    const bsStructure = [
      { name: t('reports.bs.assets'), value: financialData.bs.totalAssets },
      { name: t('reports.bs.liabilities'), value: financialData.bs.totalLiabilities },
      { name: t('reports.bs.equity'), value: financialData.bs.totalEquity + financialData.bs.retainedEarnings }
    ];

    const cfData = [
      { name: t('reports.cf.operating'), value: financialData.cf.operating },
      { name: t('reports.cf.investing'), value: financialData.cf.investing },
      { name: t('reports.cf.financing'), value: financialData.cf.financing },
      { name: t('reports.cf.net_change'), value: financialData.cf.operating + financialData.cf.investing + financialData.cf.financing },
    ];

    const taxChartData = [
      { name: t('reports.tab.tax'), value: taxData.outputTax, fill: '#ef4444' },
      { name: t('reports.tab.tax'), value: taxData.inputTax, fill: '#22c55e' }
    ];

    return { topExpenses, plBarData, assetData, bsStructure, cfData, taxChartData };
  }, [financialData, taxData, t]);

  const PIE_COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8', '#82ca9d'];

  const handleExport = () => {
    let data: any[] = [];
    let fileName = `Report_${activeTab}_${endDate}`;

    if (activeTab === 'trial') {
      data = turnoverData.map(a => ({
        [t('accounting.table.code')]: a.code,
        [t('accounting.table.name')]: a.name,
        [t('accounting.table.type')]: a.type,
        [t('accounting.form.debit')]: a.debitTurnover,
        [t('accounting.form.credit')]: a.creditTurnover,
        Net: a.netMovement
      }));
    } else if (activeTab === 'bs') {
      data = balanceSheetData.map(a => ({
        Code: a.code,
        Account: a.name,
        Type: a.type,
        Currency: a.currency,
        Balance: a.balanceAtDate,
        Balance_Base: a.balanceInBase
      }));
    } else if (activeTab === 'pl') {
        data = [
            ...financialData.pl.revenues.map(r => ({ Cat: 'Revenue', Acc: r.name, Amt: r.creditTurnover - r.debitTurnover })),
            ...financialData.pl.expenses.map(e => ({ Cat: 'Expense', Acc: e.name, Amt: e.debitTurnover - e.creditTurnover })),
            { Cat: 'Total', Acc: 'Net Profit', Amt: financialData.pl.netProfit }
        ];
    }

    if (data.length > 0) exportToExcel(data, fileName);
  };

  const handlePrint = () => {
    window.print();
  };

  const renderAgingTable = (data: any[], title: string, type: 'AR' | 'AP') => (
    <div className="mb-8">
      <h3 className={`text-lg font-bold mb-4 uppercase tracking-wider border-b-2 pb-2 ${type === 'AR' ? 'border-[color:var(--mint)] text-[var(--mint)] dark:text-[var(--mint)]' : 'border-[color:var(--coral)] text-[var(--coral)] dark:text-[var(--coral)]'}`}>
        {title}
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead className="bg-light-bg dark:bg-dark-bg font-bold text-light-textSec dark:text-dark-textSec">
            <tr>
              <th className="py-2 px-3 border-b border-light-border dark:border-dark-border">{t('contacts.table.name')}</th>
              <th className="py-2 px-3 border-b border-light-border dark:border-dark-border text-right">{t('common.total')}</th>
              <th className="py-2 px-3 border-b border-light-border dark:border-dark-border text-right text-[var(--mint)]">Current</th>
              <th className="py-2 px-3 border-b border-light-border dark:border-dark-border text-right text-[var(--amber)]">1-30</th>
              <th className="py-2 px-3 border-b border-light-border dark:border-dark-border text-right text-[var(--amber)]">31-60</th>
              <th className="py-2 px-3 border-b border-light-border dark:border-dark-border text-right text-[var(--coral)]">61-90</th>
              <th className="py-2 px-3 border-b border-light-border dark:border-dark-border text-right text-[var(--coral)] font-bold">90+</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row: any, idx) => (
              <tr key={idx} className="border-b border-light-border dark:border-dark-border hover:bg-light-bg dark:hover:bg-dark-bg">
                <td className="py-2 px-3 font-medium text-light-text dark:text-dark-text">{row.name}</td>
                <td className="py-2 px-3 text-right font-bold">{formatCurrency(row.total)}</td>
                <td className="py-2 px-3 text-right">{row.current > 0 ? formatCurrency(row.current) : '-'}</td>
                <td className="py-2 px-3 text-right">{row.d30 > 0 ? formatCurrency(row.d30) : '-'}</td>
                <td className="py-2 px-3 text-right">{row.d60 > 0 ? formatCurrency(row.d60) : '-'}</td>
                <td className="py-2 px-3 text-right">{row.d90 > 0 ? formatCurrency(row.d90) : '-'}</td>
                <td className="py-2 px-3 text-right font-bold text-[var(--coral)]">{row.d90plus > 0 ? formatCurrency(row.d90plus) : '-'}</td>
              </tr>
            ))}
            {data.length === 0 && (
              <tr><td colSpan={7} className="py-4 text-center text-light-textSec dark:text-dark-textSec">{t('reports.no_data')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  if (isLoading) {
    return (
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex justify-between items-center">
          <div className="space-y-2">
            <div className="h-8 w-48 bg-light-bg dark:bg-dark-bg rounded animate-pulse" />
            <div className="h-4 w-64 bg-light-bg dark:bg-dark-bg rounded animate-pulse" />
          </div>
        </div>
        <TableSkeleton rows={12} columns={5} />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-light-text dark:text-dark-text">{t('reports.title')}</h1>
          <p className="text-light-textSec dark:text-dark-textSec text-sm">{t('reports.subtitle')}</p>
          {showTaskHint && taskHintLabel && (
            <TaskCueChip label={taskHintLabel} isExiting={isTaskHintExiting} />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          
          <div className="flex bg-light-bg dark:bg-dark-bg rounded-lg p-0.5 border border-light-border dark:border-dark-border">
             <button 
               onClick={() => setViewMode('table')}
               className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center ${viewMode === 'table' ? 'bg-light-card dark:bg-dark-card text-[var(--iris)] shadow-sm' : 'text-light-textSec dark:text-dark-textSec'}`}
             >
               Table
             </button>
             <button 
               onClick={() => setViewMode('chart')}
               className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center ${viewMode === 'chart' ? 'bg-light-card dark:bg-dark-card text-[var(--iris)] shadow-sm' : 'text-light-textSec dark:text-dark-textSec'}`}
             >
               Chart
             </button>
          </div>

          {activeTab !== 'aging' && activeTab !== 'abc' && (
            <div className="flex items-center bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-lg p-1">
              <input 
                type="date" 
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-transparent text-sm px-2 py-1 outline-none text-light-text dark:text-dark-text"
              />
              <span className="text-light-textSec dark:text-dark-textSec">-</span>
              <input 
                type="date" 
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-transparent text-sm px-2 py-1 outline-none text-light-text dark:text-dark-text"
              />
            </div>
          )}

          <div className="flex bg-light-bg dark:bg-dark-bg rounded-lg p-0.5 border border-light-border dark:border-dark-border">
             <button onClick={handleExport} className="px-3 py-1.5 text-sm font-medium text-light-text dark:text-dark-textSec hover:bg-light-card dark:hover:bg-dark-card rounded-md transition-colors flex items-center">
               <Icon name="document-text" className="w-4 h-4 mr-2" /> Excel
             </button>
             <button onClick={handlePrint} className="px-3 py-1.5 text-sm font-medium text-light-text dark:text-dark-textSec hover:bg-light-card dark:hover:bg-dark-card rounded-md transition-colors flex items-center">
                {t('common.print')}
             </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex space-x-2 border-b border-light-border dark:border-dark-border overflow-x-auto no-print">
        {[
          { id: 'bs', label: t('reports.tab.bs') },
          { id: 'pl', label: t('reports.tab.pl') },
          { id: 'cf', label: t('reports.tab.cf') },
          { id: 'payroll', label: t('reports.tab.payroll') },
          { id: 'tax', label: t('reports.tab.tax') },
          { id: 'aging', label: t('reports.tab.aging') },
          { id: 'abc', label: t('reports.tab.abc') }, 
          { id: 'trial', label: t('reports.tab.trial') },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as ReportTab)}
            className={`px-4 py-3 text-sm font-medium transition-all whitespace-nowrap rounded-t-lg ${
              activeTab === tab.id
                ? 'bg-[color:var(--iris)]/15 text-[var(--iris)] border-b-2 border-[color:var(--iris)]'
                : 'text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-light-bg dark:hover:bg-dark-bg'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-sm min-h-[500px] p-8 print:p-0 print:shadow-none print:border-none">
        
        {/* Print Header */}
        <div className="hidden print:block text-center mb-8">
          <h1 className="text-xl font-bold uppercase">{settings.companyName}</h1>
          <h2 className="text-lg">
            {activeTab === 'bs' ? t('reports.tab.bs') : 
             activeTab === 'pl' ? t('reports.tab.pl') : 
             activeTab === 'cf' ? t('reports.tab.cf') : 
             activeTab === 'tax' ? t('reports.tab.tax') : 
             activeTab === 'payroll' ? t('reports.tab.payroll') :
             activeTab === 'abc' ? t('reports.tab.abc') :
             activeTab === 'aging' ? t('reports.tab.aging') : t('reports.tab.trial')}
          </h2>
          <p className="text-sm text-light-textSec dark:text-dark-textSec">
            {activeTab === 'bs' || activeTab === 'aging' ? `As of ${new Date().toLocaleDateString()}` : `${new Date(startDate).toLocaleDateString()} - ${new Date(endDate).toLocaleDateString()}`}
          </p>
        </div>

        {/* --- Inventory ABC Analysis --- */}
        {activeTab === 'abc' && (
          <div className="max-w-6xl mx-auto">
            <ABCAnalysis inventory={inventory} transactions={transactions} accounts={accounts} />
          </div>
        )}

        {/* --- Payroll Report --- */}
        {activeTab === 'payroll' && (
          <div className="max-w-6xl mx-auto">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-bold text-light-text dark:text-dark-text">{t('reports.tab.payroll')}</h3>
              <div className="text-2xl font-bold text-[var(--iris)] dark:text-[var(--iris)]">
                {formatCurrency(payrollData.totalPayroll)}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
              {/* Monthly Trend */}
              <div className="h-96 bg-light-bg dark:bg-dark-bg rounded-xl p-4 border border-light-border dark:border-dark-border">
                <h4 className="text-sm font-bold text-light-textSec dark:text-dark-textSec mb-4 text-center">Trend</h4>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={payrollData.monthlyChart}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={12} />
                    <YAxis stroke="var(--text-secondary)" fontSize={12} tickFormatter={val => `${val/1000}k`} />
                    <Tooltip 
                      cursor={{fill: 'transparent'}} 
                      formatter={(val: number) => formatCurrency(val)} 
                      contentStyle={{ backgroundColor: 'var(--surface)', border: 'none', color: 'var(--text-primary)', borderRadius: '8px' }}
                    />
                    <Bar dataKey="value" fill="#8884d8" radius={[4, 4, 0, 0]} name="Amount" />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Employee Breakdown */}
              <div className="h-96 bg-light-bg dark:bg-dark-bg rounded-xl p-4 border border-light-border dark:border-dark-border">
                <h4 className="text-sm font-bold text-light-textSec dark:text-dark-textSec mb-4 text-center">By Employee</h4>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={payrollData.employeeChart}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {payrollData.employeeChart.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: number) => formatCurrency(val)} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Employee Table */}
            <div className="overflow-x-auto border border-light-border dark:border-dark-border rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-bg dark:bg-dark-bg text-sm font-bold text-light-textSec dark:text-dark-textSec">
                  <tr>
                    <th className="py-3 px-4">{t('payroll.table.name')}</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-border dark:divide-dark-border text-sm">
                  {payrollData.employeeChart.map((row, idx) => (
                    <tr key={idx} className="hover:bg-light-bg dark:hover:bg-dark-bg">
                      <td className="py-2 px-4 font-medium text-light-text dark:text-dark-text">{row.name}</td>
                      <td className="py-2 px-4 text-right font-mono">{formatCurrency(row.value)}</td>
                      <td className="py-2 px-4 text-right text-light-textSec dark:text-dark-textSec">
                        {((row.value / payrollData.totalPayroll) * 100).toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* --- Tax Report --- */}
        {activeTab === 'tax' && (
          <div className="max-w-4xl mx-auto">
            {viewMode === 'table' ? (
              <div className="space-y-8">
                <div className="bg-light-bg dark:bg-dark-bg rounded-lg p-6 border border-light-border dark:border-dark-border">
                  <h3 className="text-lg font-bold mb-4 flex items-center">
                    <Icon name="document-text" className="w-5 h-5 mr-2 text-[var(--iris)]" />
                    {t('reports.tab.tax')}
                  </h3>
                  
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
                    <div className="p-4 bg-light-card dark:bg-dark-card rounded shadow-sm border-l-4 border-[color:var(--coral)]">
                      <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold">{t('reports.tax.output')}</div>
                      <div className="text-2xl font-mono text-[var(--coral)] font-bold">{formatCurrency(taxData.outputTax)}</div>
                    </div>
                    <div className="p-4 bg-light-card dark:bg-dark-card rounded shadow-sm border-l-4 border-[color:var(--mint)]">
                      <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold">{t('reports.tax.input')}</div>
                      <div className="text-2xl font-mono text-[var(--mint)] font-bold">{formatCurrency(taxData.inputTax)}</div>
                    </div>
                    <div className={`p-4 bg-light-card dark:bg-dark-card rounded shadow-sm border-l-4 ${taxData.netTax > 0 ? 'border-[color:var(--amber)]' : 'border-[color:var(--iris)]'}`}>
                      <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold">{t('reports.tax.net')}</div>
                      <div className={`text-2xl font-mono font-bold ${taxData.netTax > 0 ? 'text-[var(--amber)]' : 'text-[var(--iris)]'}`}>
                        {formatCurrency(Math.abs(taxData.netTax))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-96">
                <h4 className="text-center font-bold mb-4 text-light-text dark:text-dark-text">Tax Breakdown</h4>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData.taxChartData} layout="vertical" margin={{left: 40}}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis type="number" stroke="var(--text-secondary)" fontSize={12} tickFormatter={val => `${val/1000}k`}/>
                    <YAxis dataKey="name" type="category" stroke="var(--text-secondary)" fontSize={12} width={150} />
                    <Tooltip cursor={{fill: 'transparent'}} formatter={(value:number) => formatCurrency(value)} />
                    <Bar dataKey="value">
                      {chartData.taxChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {/* --- Balance Sheet --- */}
        {activeTab === 'bs' && (
          <div className="max-w-4xl mx-auto">
            {viewMode === 'table' ? (
              // TABLE MODE
              <>
                <div className="flex justify-between items-end mb-6 border-b-2 border-[color:var(--iris)] pb-2">
                  <h2 className="text-2xl font-bold text-light-text dark:text-dark-text">{t('reports.tab.bs')}</h2>
                  <span className="text-sm text-light-textSec dark:text-dark-textSec">Base: TMT</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                  {/* Assets */}
                  <div>
                    <h3 className="text-lg font-bold text-[var(--iris)] dark:text-[var(--iris)] mb-4 uppercase tracking-wider border-b border-light-border dark:border-dark-border pb-2">
                      {t('reports.bs.assets')}
                    </h3>
                    <div className="space-y-3">
                      {financialData.bs.assets.map(acc => (
                        <div key={acc.id} className="flex justify-between text-sm group">
                          <span className="text-light-text dark:text-dark-textSec group-hover:text-[var(--iris)]">
                            {acc.code} {acc.name}
                            {acc.currency && acc.currency !== 'TMT' && <span className="text-xs text-light-textSec dark:text-dark-textSec ml-1">({acc.currency})</span>}
                          </span>
                          <span className="font-mono font-medium">{formatCurrency(acc.balanceInBase)}</span>
                        </div>
                      ))}
                      <div className="border-t-2 border-black dark:border-white pt-2 mt-4 flex justify-between font-bold text-lg">
                        <span>{t('reports.bs.total_assets')}</span>
                        <span>{formatCurrency(financialData.bs.totalAssets)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Liabilities & Equity */}
                  <div>
                    <h3 className="text-lg font-bold text-[var(--coral)] dark:text-[var(--coral)] mb-4 uppercase tracking-wider border-b border-light-border dark:border-dark-border pb-2">
                      {t('reports.bs.liabilities')}
                    </h3>
                    <div className="space-y-3 mb-8">
                      {financialData.bs.liabilities.map(acc => (
                        <div key={acc.id} className="flex justify-between text-sm">
                          <span className="text-light-text dark:text-dark-textSec">{acc.code} {acc.name}</span>
                          <span className="font-mono font-medium">{formatCurrency(acc.balanceInBase)}</span>
                        </div>
                      ))}
                      <div className="border-t border-light-border dark:border-dark-border pt-2 flex justify-between font-bold">
                        <span>Total Liab.</span>
                        <span>{formatCurrency(financialData.bs.totalLiabilities)}</span>
                      </div>
                    </div>

                    <h3 className="text-lg font-bold text-[var(--iris)] dark:text-[var(--iris)] mb-4 uppercase tracking-wider border-b border-light-border dark:border-dark-border pb-2">
                      {t('reports.bs.equity')}
                    </h3>
                    <div className="space-y-3">
                      {financialData.bs.equity.map(acc => (
                        <div key={acc.id} className="flex justify-between text-sm">
                          <span className="text-light-text dark:text-dark-textSec">{acc.code} {acc.name}</span>
                          <span className="font-mono font-medium">{formatCurrency(acc.balanceInBase)}</span>
                        </div>
                      ))}
                      <div className="flex justify-between text-sm font-bold text-[var(--iris)] dark:text-[var(--iris)] py-1 bg-[color:var(--iris)]/12 dark:bg-[color:var(--iris)]/10 px-1 rounded">
                        <span>{t('reports.bs.retained_earnings')}</span>
                        <span className="font-mono">{formatCurrency(financialData.bs.retainedEarnings)}</span>
                      </div>
                      <div className="border-t-2 border-black dark:border-white pt-2 mt-4 flex justify-between font-bold text-lg">
                        <span>{t('reports.bs.total_le')}</span>
                        <span>{formatCurrency(financialData.bs.totalLiabilities + financialData.bs.totalEquity + financialData.bs.retainedEarnings)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              // CHART MODE
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="h-96">
                  <h4 className="text-center font-bold mb-4 text-light-text dark:text-dark-text">Structure</h4>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={chartData.assetData}
                        cx="50%"
                        cy="50%"
                        outerRadius={80}
                        fill="#8884d8"
                        dataKey="value"
                        label={({name, percent}) => `${name} ${(percent * 100).toFixed(0)}%`}
                      >
                        {chartData.assetData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value:number) => formatCurrency(value)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="h-96">
                  <h4 className="text-center font-bold mb-4 text-light-text dark:text-dark-text">Capital</h4>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData.bsStructure}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                      <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={12} />
                      <YAxis stroke="var(--text-secondary)" fontSize={12} tickFormatter={val => `${val/1000}k`} />
                      <Tooltip cursor={{fill: 'transparent'}} formatter={(value:number) => formatCurrency(value)} />
                      <Bar dataKey="value" fill={COLORS.primary}>
                        <Cell fill={COLORS.secondary} />
                        <Cell fill={COLORS.charts.fixedAssets} />
                        <Cell fill={COLORS.charts.receivables} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        )}

        {/* --- Profit & Loss --- */}
        {activeTab === 'pl' && (
          <div className="max-w-3xl mx-auto">
            {viewMode === 'table' ? (
              // TABLE MODE
              <>
                <div className="flex justify-between items-end mb-6 border-b-2 border-[color:var(--iris)] pb-2">
                  <h2 className="text-2xl font-bold text-light-text dark:text-dark-text">{t('reports.tab.pl')}</h2>
                  <span className="text-sm text-light-textSec dark:text-dark-textSec">Period: {new Date(startDate).toLocaleDateString()} - {new Date(endDate).toLocaleDateString()}</span>
                </div>

                <div className="space-y-8">
                  {/* Income */}
                  <div>
                    <h3 className="text-lg font-bold text-[var(--mint)] dark:text-[var(--mint)] mb-3 bg-[color:var(--mint)]/12 dark:bg-[color:var(--mint)]/20 p-2 rounded">
                      {t('reports.pl.revenue')}
                    </h3>
                    <div className="space-y-2 px-4">
                      {financialData.pl.revenues.map(acc => (
                        <div key={acc.id} className="flex justify-between text-sm border-b border-dashed border-light-border dark:border-dark-border pb-1">
                          <span className="text-light-text dark:text-dark-textSec">{acc.name}</span>
                          <span className="font-mono">{formatCurrency(acc.creditTurnover - acc.debitTurnover)}</span>
                        </div>
                      ))}
                      {financialData.pl.revenues.length === 0 && <div className="text-light-textSec dark:text-dark-textSec italic">{t('reports.pl.no_revenue')}</div>}
                      <div className="flex justify-between font-bold text-lg pt-2">
                        <span>{t('reports.pl.total_revenue')}</span>
                        <span>{formatCurrency(financialData.pl.totalRevenue)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Expense */}
                  <div>
                    <h3 className="text-lg font-bold text-[var(--coral)] dark:text-[var(--coral)] mb-3 bg-[color:var(--coral)]/12 dark:bg-[color:var(--coral)]/20 p-2 rounded">
                      {t('reports.pl.expense')}
                    </h3>
                    <div className="space-y-2 px-4">
                      {financialData.pl.expenses.map(acc => (
                        <div key={acc.id} className="flex justify-between text-sm border-b border-dashed border-light-border dark:border-dark-border pb-1">
                          <span className="text-light-text dark:text-dark-textSec">{acc.name}</span>
                          <span className="font-mono">{formatCurrency(acc.debitTurnover - acc.creditTurnover)}</span>
                        </div>
                      ))}
                      {financialData.pl.expenses.length === 0 && <div className="text-light-textSec dark:text-dark-textSec italic">{t('reports.pl.no_expenses')}</div>}
                      <div className="flex justify-between font-bold text-lg pt-2">
                        <span>{t('reports.pl.total_expenses')}</span>
                        <span>{formatCurrency(financialData.pl.totalExpense)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Net Profit */}
                  <div className="border-t-2 border-black dark:border-white pt-4 mt-8">
                    <div className="flex justify-between items-center text-xl font-bold">
                      <span>{t('reports.pl.net_profit')}</span>
                      <span className={`${financialData.pl.netProfit >= 0 ? 'text-[var(--mint)]' : 'text-[var(--coral)]'}`}>
                        {formatCurrency(financialData.pl.netProfit)}
                      </span>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              // CHART MODE
              <div className="space-y-12">
                <div className="h-96">
                  <h4 className="text-center font-bold mb-4 text-light-text dark:text-dark-text">Summary</h4>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData.plBarData} layout="vertical" margin={{left: 40}}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                      <XAxis type="number" stroke="var(--text-secondary)" fontSize={12} tickFormatter={val => `${val/1000}k`}/>
                      <YAxis dataKey="name" type="category" stroke="var(--text-secondary)" fontSize={12} width={80} />
                      <Tooltip cursor={{fill: 'transparent'}} formatter={(value:number) => formatCurrency(value)} />
                      <Bar dataKey="value">
                        <Cell fill={COLORS.secondary} />
                        <Cell fill={COLORS.accent} />
                        <Cell fill={financialData.pl.netProfit >= 0 ? '#4CAF50' : '#F44336'} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="h-96">
                  <h4 className="text-center font-bold mb-4 text-light-text dark:text-dark-text">Expense Breakdown</h4>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={chartData.topExpenses}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={90}
                        paddingAngle={5}
                        dataKey="value"
                        label={({name}) => name}
                      >
                        {chartData.topExpenses.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value:number) => formatCurrency(value)} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        )}

        {/* --- Cash Flow --- */}
        {activeTab === 'cf' && (
          <div className="max-w-3xl mx-auto">
            {viewMode === 'table' ? (
              // TABLE MODE
              <>
                <div className="flex justify-between items-end mb-6 border-b-2 border-[color:var(--iris)] pb-2">
                  <h2 className="text-2xl font-bold text-light-text dark:text-dark-text">{t('reports.tab.cf')}</h2>
                  <span className="text-sm text-light-textSec dark:text-dark-textSec">Direct Method</span>
                </div>

                <div className="space-y-6">
                  <div className="p-4 bg-light-bg dark:bg-dark-bg rounded-lg border border-light-border dark:border-dark-border">
                    <h3 className="text-lg font-bold text-[var(--iris)] dark:text-[var(--iris)] mb-4">{t('reports.cf.operating')}</h3>
                    <div className="flex justify-between items-center text-xl">
                      <span>Net</span>
                      <span className={`font-mono font-bold ${financialData.cf.operating >= 0 ? 'text-[var(--mint)]' : 'text-[var(--coral)]'}`}>
                        {formatCurrency(financialData.cf.operating)}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 bg-light-bg dark:bg-dark-bg rounded-lg border border-light-border dark:border-dark-border">
                    <h3 className="text-lg font-bold text-[var(--iris)] dark:text-[var(--iris)] mb-4">{t('reports.cf.investing')}</h3>
                    <div className="flex justify-between items-center text-xl">
                      <span>Net</span>
                      <span className={`font-mono font-bold ${financialData.cf.investing >= 0 ? 'text-[var(--mint)]' : 'text-[var(--coral)]'}`}>
                        {formatCurrency(financialData.cf.investing)}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 bg-light-bg dark:bg-dark-bg rounded-lg border border-light-border dark:border-dark-border">
                    <h3 className="text-lg font-bold text-[var(--amber)] dark:text-[var(--amber)] mb-4">{t('reports.cf.financing')}</h3>
                    <div className="flex justify-between items-center text-xl">
                      <span>Net</span>
                      <span className={`font-mono font-bold ${financialData.cf.financing >= 0 ? 'text-[var(--mint)]' : 'text-[var(--coral)]'}`}>
                        {formatCurrency(financialData.cf.financing)}
                      </span>
                    </div>
                  </div>

                  <div className="border-t-2 border-black dark:border-white pt-6 mt-4">
                    <div className="flex justify-between items-center text-2xl font-bold">
                      <span>{t('reports.cf.net_change')}</span>
                      <span className={`font-mono ${
                        (financialData.cf.operating + financialData.cf.investing + financialData.cf.financing) >= 0 
                        ? 'text-[var(--mint)]' : 'text-[var(--coral)]'
                      }`}>
                        {formatCurrency(financialData.cf.operating + financialData.cf.investing + financialData.cf.financing)}
                      </span>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              // CHART MODE
              <div className="h-96">
                <h4 className="text-center font-bold mb-6 text-light-text dark:text-dark-text">Cash Flow Components</h4>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData.cfData} margin={{top: 20}}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={12} />
                    <YAxis stroke="var(--text-secondary)" fontSize={12} tickFormatter={val => `${val/1000}k`} />
                    <Tooltip cursor={{fill: 'transparent'}} formatter={(value:number) => formatCurrency(value)} />
                    <Bar dataKey="value">
                      {chartData.cfData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.value >= 0 ? '#4CAF50' : '#F44336'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {/* --- Aging Report --- */}
        {activeTab === 'aging' && (
          <div className="max-w-6xl mx-auto">
            <div className="flex justify-between items-end mb-8 border-b-2 border-[color:var(--iris)] pb-2">
              <h2 className="text-2xl font-bold text-light-text dark:text-dark-text">{t('reports.tab.aging')}</h2>
              <span className="text-sm text-light-textSec dark:text-dark-textSec">Based on unpaid invoices</span>
            </div>

            {renderAgingTable(agingData.ar, t('reports.aging.ar'), 'AR')}
            {renderAgingTable(agingData.ap, t('reports.aging.ap'), 'AP')}
          </div>
        )}

        {/* --- Trial Balance --- */}
        {activeTab === 'trial' && (
          <div>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-light-bg dark:bg-dark-bg text-sm font-bold text-light-textSec dark:text-dark-textSec">
                  <th className="py-3 px-4 border-b border-light-border dark:border-dark-border">{t('accounting.table.name')}</th>
                  <th className="py-3 px-4 border-b border-light-border dark:border-dark-border text-right">{t('accounting.form.debit')}</th>
                  <th className="py-3 px-4 border-b border-light-border dark:border-dark-border text-right">{t('accounting.form.credit')}</th>
                  <th className="py-3 px-4 border-b border-light-border dark:border-dark-border text-right">Net</th>
                </tr>
              </thead>
              <tbody>
                {turnoverData.filter(a => a.debitTurnover !== 0 || a.creditTurnover !== 0).map(acc => (
                  <tr key={acc.id} className="border-b border-light-border dark:border-dark-border hover:bg-light-bg dark:hover:bg-dark-bg">
                    <td className="py-2 px-4 text-sm">
                      <div className="font-medium text-light-text dark:text-dark-text">{acc.code} - {acc.name}</div>
                      <div className="text-xs text-light-textSec dark:text-dark-textSec">{acc.type}</div>
                    </td>
                    <td className="py-2 px-4 text-right font-mono text-sm text-light-text dark:text-dark-textSec">
                      {acc.debitTurnover > 0 ? formatCurrency(acc.debitTurnover) : '-'}
                    </td>
                    <td className="py-2 px-4 text-right font-mono text-sm text-light-text dark:text-dark-textSec">
                      {acc.creditTurnover > 0 ? formatCurrency(acc.creditTurnover) : '-'}
                    </td>
                    <td className="py-2 px-4 text-right font-mono text-sm font-bold">
                      {formatCurrency(acc.netMovement)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-light-bg dark:bg-dark-bg font-bold">
                  <td className="py-3 px-4 text-right">{t('common.total')}:</td>
                  <td className="py-3 px-4 text-right font-mono">
                    {formatCurrency(turnoverData.reduce((s, a) => s + a.debitTurnover, 0))}
                  </td>
                  <td className="py-3 px-4 text-right font-mono">
                    {formatCurrency(turnoverData.reduce((s, a) => s + a.creditTurnover, 0))}
                  </td>
                  <td className="py-3 px-4"></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
