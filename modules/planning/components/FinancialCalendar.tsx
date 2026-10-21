import React, { useMemo, useState } from 'react';
import { Invoice, Bill, RecurringTemplate } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { Icon } from '../../../components/Icons';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useLanguage } from '../../../context/LanguageContext';
import { parseISODate } from '../../../utils/dates';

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
    color: 'var(--text-[var(--iris)])',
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
      const d = parseISODate(inv.dueDate);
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
      const d = parseISODate(bill.dueDate);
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
      const d = parseISODate(rec.nextRunDate);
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
    
    const now = new Date();
    const todayDay = now.getDate();
    // Год тоже сравнивается: иначе январь следующего года считался «текущим».
    const isCurrentMonth = now.getMonth() === currentDate.getMonth() && now.getFullYear() === currentDate.getFullYear();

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
      days.push(<div key={`empty-${i}`} className="bg-[var(--bg-sunken)]/50 min-h-[100px] border border-[var(--border-hair)]" />);
    }

    // Days
    for (let i = 1; i <= daysInMonth; i++) {
      const dayData = events.get(i);
      const now = new Date();
      const isToday = now.getDate() === i && now.getMonth() === currentDate.getMonth() && now.getFullYear() === currentDate.getFullYear();
      const hasActivity = dayData && (dayData.in > 0 || dayData.out > 0);

      days.push(
        <div key={i} className={`min-h-[100px] border border-[var(--border-hair)] p-2 relative group transition-colors ${isToday ? 'bg-[color:var(--iris)]/12' : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-sunken)]'}`}>
          <div className="flex justify-between items-start">
            <span className={`text-sm font-bold ${isToday ? 'text-[var(--iris)]' : 'text-[var(--text-2)]'}`}>{i}</span>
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
                 <div key={idx} className="text-[10px] truncate bg-[var(--bg-sunken)] px-1 rounded text-[var(--text-2)]" title={item}>
                   {item}
                 </div>
               ))}
               {dayData.items.length > 3 && (
                 <div className="text-[10px] text-[var(--text-2)]">+{dayData.items.length - 3} more</div>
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
      <div className="flex justify-between items-center bg-[var(--bg-surface)] p-4 rounded-xl border border-[var(--border-hair)] shadow-sm">
        <button onClick={() => changeMonth(-1)} className="p-2 hover:bg-[var(--bg-sunken)] rounded-full transition-colors">
          <Icon name="arrowRight" className="w-5 h-5 transform rotate-180" />
        </button>
        <h2 className="text-lg font-bold text-[var(--text-1)] capitalize">
          {currentDate.toLocaleString(localeCode, { month: 'long', year: 'numeric' })}
        </h2>
        <button onClick={() => changeMonth(1)} className="p-2 hover:bg-[var(--bg-sunken)] rounded-full transition-colors">
          <Icon name="arrowRight" className="w-5 h-5" />
        </button>
      </div>

      {/* Calendar Grid */}
      <div className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] shadow-sm overflow-hidden">
        <div className="grid grid-cols-7 bg-[var(--bg-sunken)] text-center py-2 border-b border-[var(--border-hair)]">
          {daysOfWeek.map(d => (
            <div key={d} className="text-xs font-bold text-[var(--text-2)] uppercase">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {renderCalendarDays()}
        </div>
      </div>

      {/* Forecast Chart */}
      <div className="bg-[var(--bg-surface)] p-6 rounded-xl border border-[var(--border-hair)] shadow-sm">
        <h3 className="text-lg font-bold mb-4 text-[var(--text-1)]">{t('planning.chart.balance_forecast')}</h3>
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={forecastData}>
              <defs>
                <linearGradient id="colorBalance" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--iris)" stopOpacity={0.8}/>
                  <stop offset="95%" stopColor="var(--iris)" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} opacity={0.35} />
              <XAxis dataKey="day" stroke={chartAxisColor} tick={{fontSize: 12}} />
              <YAxis stroke={chartAxisColor} tickFormatter={val => `${val/1000}k`} tick={{fontSize: 12}} />
              <Tooltip 
                formatter={(val: number) => formatCurrency(val)} 
                contentStyle={chartTooltipStyle}
              />
              <Area type="monotone" dataKey="balance" stroke="var(--iris)" fillOpacity={1} fill="url(#colorBalance)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-[var(--text-2)] mt-2 text-center">
          {t('planning.disclaimer')}
        </p>
      </div>
    </div>
  );
};
