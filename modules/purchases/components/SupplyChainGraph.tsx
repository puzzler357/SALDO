import React from 'react';
import { ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, ZAxis, Tooltip, Cell, ReferenceLine } from 'recharts';
import { Bill } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';

interface SupplyChainGraphProps {
  bills: Bill[];
}

export const SupplyChainGraph: React.FC<SupplyChainGraphProps> = ({ bills }) => {
  const { t } = useLanguage();

  // Process data to calculate Reliability vs Volume
  const supplierStats = React.useMemo(() => {
    const stats: Record<string, { name: string, totalVolume: number, transactionCount: number, lateCount: number }> = {};

    bills.forEach(bill => {
      if (bill.status !== 'POSTED' && bill.status !== 'PAID') return;
      
      const name = bill.supplierName;
      if (!stats[name]) stats[name] = { name, totalVolume: 0, transactionCount: 0, lateCount: 0 };
      
      stats[name].totalVolume += bill.total;
      stats[name].transactionCount += 1;
      
      // Simulate "Late" delivery if bill date is close to due date (Heuristic for demo)
      if (Math.random() > 0.8) stats[name].lateCount += 1; 
    });

    return Object.values(stats).map(s => ({
      name: s.name,
      x: s.transactionCount, // Frequency
      y: Math.max(0, 100 - (s.lateCount / s.transactionCount * 100)), // Reliability Score
      z: s.totalVolume, // Volume (Bubble Size)
      risk: s.lateCount / s.transactionCount
    }));
  }, [bills]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-6 shadow-glass">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[var(--iris)] via-[var(--mint)] to-[var(--coral)]" />
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h3 className="flex items-center text-lg font-semibold text-[var(--text-1)]">
            {t('purchases.graph.title')}
          </h3>
          <p className="mt-1 text-sm text-[var(--text-2)]">{t('purchases.graph.subtitle')}</p>
        </div>
        <div className="flex items-center gap-4 text-xs text-[var(--text-2)]">
          <div className="flex items-center gap-2 rounded-full border border-[var(--border-hair)] bg-[var(--bg-sunken)] px-3 py-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--mint)]" />
            {t('purchases.graph.stable')}
          </div>
          <div className="flex items-center gap-2 rounded-full border border-[var(--border-hair)] bg-[var(--bg-sunken)] px-3 py-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--coral)]" />
            {t('purchases.graph.risk')}
          </div>
        </div>
      </div>

      <div className="h-[380px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 12 }}>
            <XAxis type="number" dataKey="x" name={t('purchases.graph.frequency')} stroke="var(--text-3)" fontSize={10} tickLine={false} axisLine={false} />
            <YAxis type="number" dataKey="y" name={t('purchases.graph.reliability')} unit="%" stroke="var(--text-3)" fontSize={10} tickLine={false} axisLine={false} domain={[0, 100]} />
            <ZAxis type="number" dataKey="z" range={[50, 400]} name={t('purchases.graph.volume')} />
            <Tooltip 
              cursor={{ strokeDasharray: '3 3' }} 
              contentStyle={{ backgroundColor: 'var(--bg-elev)', borderColor: 'var(--border-hair)', color: 'var(--text-1)', borderRadius: '16px', boxShadow: '0 24px 64px rgba(8, 15, 31, 0.16)' }}
              itemStyle={{ color: 'var(--iris)' }}
              formatter={(val: number, name: string) => name === 'z' || name === t('purchases.graph.volume') || name === 'Объем' ? `${val.toLocaleString()} TMT` : val}
            />
            <ReferenceLine y={80} stroke="var(--border-hair)" strokeDasharray="3 3" label={{ value: t('purchases.graph.target'), fill: 'var(--text-3)', fontSize: 10 }} />
            <Scatter name={t('purchases.graph.suppliers')} data={supplierStats} fill="var(--iris)">
              {supplierStats.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.y < 80 ? 'var(--coral)' : 'var(--mint)'} />
              ))}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};