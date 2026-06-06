import React, { useMemo, useState } from 'react';
import { Invoice, Bill, RecurringTemplate } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { Icon } from '../../../components/Icons';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useLanguage } from '../../../context/LanguageContext';

interface FinancialCalendarProps {
  invoices: Invoice[];
  bills: Bill[];
  recurring: RecurringTemplate[];
  currentCashBalance: number;
}

export const FinancialCalendar: React.FC<FinancialCalendarProps> = ({ invoices, bills, recurring, currentCashBalance }) => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const { t, language } = useLanguage();
  const chartAxisColor = 'var(--text-tertiary)';
  const chartGridColor = 'var(--border-subtle)';
  const chartTooltipStyle = {
    backgroundColor: 'var(--surface-elevated)',
    border: '1px solid var(--border-strong)',
    color: 'var(--text-primary)',
    borderRadius: '8px',
  } as const;

  const daysInMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate();
  const firstDayOfMonth = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1).getDay(); // 0 = Sun
  
  // Adjust for Monday start (0 = Mon, 6 = Sun)
  const startOffset = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1;

  // Generate localized days of week
  const daysOfWeek = useMemo(() => {
    // Create a date for a known Monday
    const baseDate = new Date(2024, 0, 1); 
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(baseDate);
      d.setDate(baseDate.getDate() + i);
      // Use "tk" locale explicitly if selected, otherwise language code
      const locale = language === 'tk' ? 'tk-TM' : language; 
      days.push(d.toLocaleDateString(locale, { weekday: 'short' }));
    }
    return days;
  }, [language]);

  const events = useMemo(() => {
    const map = new Map<number, { in: number, out: number, items: string[] }>();

    // 1. Invoices (Money In)
    invoices.forEach(inv => {
      if (inv.status !== 'POSTED') return; // Only posted, unpaid
      const d = new Date(inv.dueDate);
      if (d.getMonth() === currentDate.getMonth() && d.getFullYear() === currentDate.getFullYear()) {
        const day = d.getDate();
        const entry = map.get(day) || { in: 0, out: 0, items: [] };
        entry.in += inv.total;
        entry.items.push(`+ ${formatCurrency(inv.total)} (Inv #${inv.number})`);
        map.set(day, entry);
      }
    });

    // 2. Bills (Money Out)
    bills.forEach(bill => {
      if (bill.status !== 'POSTED') return;
      const d = new Date(bill.dueDate);
      if (d.getMonth() === currentDate.getMonth() && d.getFullYear() === currentDate.getFullYear()) {
        const day = d.getDate();
        const entry = map.get(day) || { in: 0, out: 0, items: [] };
        entry.out += bill.total;
        entry.items.push(`- ${formatCurrency(bill.total)} (Bill #${bill.number})`);
        map.set(day, entry);
      }
    });

    // 3. Recurring (Projected Out)
    recurring.forEach(rec => {
      if (!rec.active) return;
      const d = new Date(rec.nextRunDate);
      // Simple logic: if next run date is in this month
      if (d.getMonth() === currentDate.getMonth() && d.getFullYear() === currentDate.getFullYear()) {
        const day = d.getDate();
        const entry = map.get(day) || { in: 0, out: 0, items: [] };
        entry.out += rec.amount;
        entry.items.push(`- ${formatCurrency(rec.amount)} (Rec: ${rec.description})`);
        map.set(day, entry);
      }
    });

    return map;
  }, [invoices, bills, recurring, currentDate]);

  // Generate Forecast Data
  const forecastData = useMemo(() => {
    let runningBalance = currentCashBalance;
    const data = [];
    
    const todayDay = new Date().getDate();
    const isCurrentMonth = new Date().getMonth() === currentDate.getMonth();

    for (let i = 1; i <= daysInMonth; i++) {
      const dayEvents = events.get(i);
      if (dayEvents) {
        // Only apply effect if date is in future (simplification)
        if (!isCurrentMonth || i >= todayDay) {
           runningBalance += dayEvents.in - dayEvents.out;
        }
      }
      data.push({ day: i, balance: runningBalance });
    }
    return data;
  }, [events, daysInMonth, currentCashBalance, currentDate]);

  const changeMonth = (offset: number) => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + offset, 1));
  };

  const renderCalendarDays = () => {
    const days = [];
    // Empty cells for offset
    for (let i = 0; i < startOffset; i++) {
      days.push(<div key={`empty-${i}`} className="bg-light-bg dark:bg-dark-bg/50 min-h-[100px] border border-light-border dark:border-dark-border" />);
    }

    // Days
    for (let i = 1; i <= daysInMonth; i++) {
      const dayData = events.get(i);
      const isToday = new Date().getDate() === i && new Date().getMonth() === currentDate.getMonth();
      const hasActivity = dayData && (dayData.in > 0 || dayData.out > 0);

      days.push(
        <div key={i} className={`min-h-[100px] border border-light-border dark:border-dark-border p-2 relative group transition-colors ${isToday ? 'bg-[color:var(--iris)]/12 dark:bg-[color:var(--iris)]/20' : 'bg-light-card dark:bg-dark-card hover:bg-light-bg dark:hover:bg-dark-bg'}`}>
          <div className="flex justify-between items-start">
            <span className={`text-sm font-bold ${isToday ? 'text-[var(--iris)]' : 'text-light-textSec dark:text-dark-textSec'}`}>{i}</span>
            {hasActivity && (
              <div className="flex flex-col text-xs font-mono text-right">
                {dayData.in > 0 && <span className="text-[var(--mint)]">+{formatCurrency(dayData.in)}</span>}
                {dayData.out > 0 && <span className="text-[var(--coral)]">-{formatCurrency(dayData.out)}</span>}
              </div>
            )}
          </div>
          
          {hasActivity && (
            <div className="mt-2 space-y-1">
               {dayData.items.slice(0, 3).map((item, idx) => (
                 <div key={idx} className="text-[10px] truncate bg-light-bg dark:bg-dark-bg px-1 rounded text-light-textSec dark:text-dark-textSec" title={item}>
                   {item}
                 </div>
               ))}
               {dayData.items.length > 3 && (
                 <div className="text-[10px] text-light-textSec dark:text-dark-textSec">+{dayData.items.length - 3} more</div>
               )}
            </div>
          )}
        </div>
      );
    }
    return days;
  };

  const localeCode = language === 'tk' ? 'tk-TM' : language;

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="flex justify-between items-center bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
        <button onClick={() => changeMonth(-1)} className="p-2 hover:bg-light-bg dark:hover:bg-dark-bg rounded-full transition-colors">
          <Icon name="arrowRight" className="w-5 h-5 transform rotate-180" />
        </button>
        <h2 className="text-lg font-bold text-light-text dark:text-dark-text capitalize">
          {currentDate.toLocaleString(localeCode, { month: 'long', year: 'numeric' })}
        </h2>
        <button onClick={() => changeMonth(1)} className="p-2 hover:bg-light-bg dark:hover:bg-dark-bg rounded-full transition-colors">
          <Icon name="arrowRight" className="w-5 h-5" />
        </button>
      </div>

      {/* Calendar Grid */}
      <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-sm overflow-hidden">
        <div className="grid grid-cols-7 bg-light-bg dark:bg-dark-bg text-center py-2 border-b border-light-border dark:border-dark-border">
          {daysOfWeek.map(d => (
            <div key={d} className="text-xs font-bold text-light-textSec dark:text-dark-textSec uppercase">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {renderCalendarDays()}
        </div>
      </div>

      {/* Forecast Chart */}
      <div className="bg-light-card dark:bg-dark-card p-6 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
        <h3 className="text-lg font-bold mb-4 text-light-text dark:text-dark-text">{t('planning.chart.balance_forecast')}</h3>
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={forecastData}>
              <defs>
                <linearGradient id="colorBalance" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#1E88E5" stopOpacity={0.8}/>
                  <stop offset="95%" stopColor="#1E88E5" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} opacity={0.35} />
              <XAxis dataKey="day" stroke={chartAxisColor} tick={{fontSize: 12}} />
              <YAxis stroke={chartAxisColor} tickFormatter={val => `${val/1000}k`} tick={{fontSize: 12}} />
              <Tooltip 
                formatter={(val: number) => formatCurrency(val)} 
                contentStyle={chartTooltipStyle}
              />
              <Area type="monotone" dataKey="balance" stroke="#1E88E5" fillOpacity={1} fill="url(#colorBalance)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-light-textSec dark:text-dark-textSec mt-2 text-center">
          {t('planning.disclaimer')}
        </p>
      </div>
    </div>
  );
};
