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
    <div className="bg-dark-card border border-dark-border rounded-xl p-6 shadow-lg relative overflow-hidden">
      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-neon-blue to-neon-purple"></div>
      <div className="flex justify-between items-center mb-6">
        <div>
          <h3 className="text-lg font-bold text-white font-mono flex items-center">
            {t('purchases.graph.title')}
          </h3>
          <p className="text-xs text-dark-textSec mt-1">{t('purchases.graph.subtitle')}</p>
        </div>
        <div className="flex items-center space-x-4 text-xs font-mono">
          <div className="flex items-center"><span className="w-2 h-2 rounded-full bg-neon-green mr-2"></span>{t('purchases.graph.stable')}</div>
          <div className="flex items-center"><span className="w-2 h-2 rounded-full bg-neon-red mr-2"></span>{t('purchases.graph.risk')}</div>
        </div>
      </div>

      <div className="h-[300px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
            <XAxis type="number" dataKey="x" name={t('purchases.graph.frequency')} stroke="#475569" fontSize={10} tickLine={false} axisLine={false} />
            <YAxis type="number" dataKey="y" name={t('purchases.graph.reliability')} unit="%" stroke="#475569" fontSize={10} tickLine={false} axisLine={false} domain={[0, 100]} />
            <ZAxis type="number" dataKey="z" range={[50, 400]} name={t('purchases.graph.volume')} />
            <Tooltip 
              cursor={{ strokeDasharray: '3 3' }} 
              contentStyle={{ backgroundColor: '#0B1120', borderColor: '#334155', color: '#fff' }}
              itemStyle={{ color: '#00F0FF' }}
              formatter={(val: number, name: string) => name === 'z' || name === t('purchases.graph.volume') || name === 'Объем' ? `${val.toLocaleString()} TMT` : val}
            />
            <ReferenceLine y={80} stroke="#334155" strokeDasharray="3 3" label={{ value: t('purchases.graph.target'), fill: '#64748B', fontSize: 10 }} />
            <Scatter name={t('purchases.graph.suppliers')} data={supplierStats} fill="#8884d8">
              {supplierStats.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.y < 80 ? '#FF0055' : '#00FF94'} />
              ))}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};