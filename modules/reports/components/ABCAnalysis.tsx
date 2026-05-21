import React, { useMemo } from 'react';
import { InventoryItem, Transaction, Account } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell, ComposedChart, Line, CartesianGrid, Legend } from 'recharts';
import { useLanguage } from '../../../context/LanguageContext';

interface ABCAnalysisProps {
  inventory: InventoryItem[];
  transactions: Transaction[];
  accounts: Account[];
}

// Интерфейс для результатов анализа
interface ABCItem {
  id: string;
  name: string;
  sku: string;
  consumptionValue: number; // Стоимость потребления
  cumulativePercent: number;
  category: 'A' | 'B' | 'C';
  currentStockValue: number;
}

export const ABCAnalysis: React.FC<ABCAnalysisProps> = ({ inventory, transactions, accounts }) => {
  const { t } = useLanguage();
  
  // 1. Вычисление данных ABC
  const analysisData = useMemo(() => {
    let totalValue = 0;
    const items = inventory.map(item => {
      // Симуляция оборота для демонстрации
      const simulatedTurnover = Math.max(5, (100 - item.quantity) * 2); 
      const consumption = item.averageCost * simulatedTurnover;
      totalValue += consumption;
      
      return {
        id: item.id,
        name: item.name,
        sku: item.sku,
        consumptionValue: consumption,
        currentStockValue: item.quantity * item.averageCost
      };
    });

    // Сортировка по убыванию ценности
    items.sort((a, b) => b.consumptionValue - a.consumptionValue);

    // Расчет категорий
    let runningTotal = 0;
    const result: ABCItem[] = items.map(item => {
      runningTotal += item.consumptionValue;
      const percent = (runningTotal / totalValue) * 100;
      
      let category: 'A' | 'B' | 'C' = 'C';
      if (percent <= 80) category = 'A';
      else if (percent <= 95) category = 'B';

      return {
        ...item,
        cumulativePercent: percent,
        category
      };
    });

    return result;
  }, [inventory, accounts]);

  const stats = {
    A: analysisData.filter(i => i.category === 'A'),
    B: analysisData.filter(i => i.category === 'B'),
    C: analysisData.filter(i => i.category === 'C'),
  };

  const chartData = analysisData.slice(0, 20); // Топ 20 для графика

  return (
    <div className="space-y-8 animate-fade-in-up">
      {/* Описание методики */}
      <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-xl border border-blue-100 dark:border-blue-800">
        <h3 className="text-lg font-bold text-blue-800 dark:text-blue-300 mb-2">{t('reports.abc.title')}</h3>
        <p className="text-sm text-blue-700 dark:text-blue-400">
          {t('reports.abc.method_desc')}
          <br/>
          <span className="font-bold">{t('reports.abc.cat_a')}</span>: ~80% / ~20%. {t('reports.abc.cat_a_desc').split('.').pop()}
          <br/>
          <span className="font-bold">{t('reports.abc.cat_b')}</span>: ~15% / ~30%. {t('reports.abc.cat_b_desc').split('.').pop()}
          <br/>
          <span className="font-bold">{t('reports.abc.cat_c')}</span>: ~5% / ~50%. {t('reports.abc.cat_c_desc').split('.').pop()}
        </p>
      </div>

      {/* KPI Карточки */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-gray-800 p-6 rounded-xl border border-gray-300 dark:border-gray-600 shadow-sm border-l-4 border-l-green-500">
          <div className="flex justify-between items-center">
            <h4 className="text-lg font-bold text-gray-800 dark:text-white">{t('reports.abc.cat_a')}</h4>
            <span className="bg-green-100 text-green-800 text-xs px-2 py-1 rounded-full font-bold">{t('reports.abc.badge_high')}</span>
          </div>
          <div className="mt-4 text-3xl font-mono font-bold text-green-600 dark:text-green-400">
            {stats.A.length} <span className="text-sm text-gray-500 font-sans">{t('reports.abc.items_count')}</span>
          </div>
          <p className="text-xs text-gray-500 mt-2">
            {t('reports.abc.advice_a')}
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-6 rounded-xl border border-gray-300 dark:border-gray-600 shadow-sm border-l-4 border-l-yellow-500">
          <div className="flex justify-between items-center">
            <h4 className="text-lg font-bold text-gray-800 dark:text-white">{t('reports.abc.cat_b')}</h4>
            <span className="bg-yellow-100 text-yellow-800 text-xs px-2 py-1 rounded-full font-bold">{t('reports.abc.badge_med')}</span>
          </div>
          <div className="mt-4 text-3xl font-mono font-bold text-yellow-600 dark:text-yellow-400">
            {stats.B.length} <span className="text-sm text-gray-500 font-sans">{t('reports.abc.items_count')}</span>
          </div>
          <p className="text-xs text-gray-500 mt-2">
            {t('reports.abc.advice_b')}
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-6 rounded-xl border border-gray-300 dark:border-gray-600 shadow-sm border-l-4 border-l-red-500">
          <div className="flex justify-between items-center">
            <h4 className="text-lg font-bold text-gray-800 dark:text-white">{t('reports.abc.cat_c')}</h4>
            <span className="bg-red-100 text-red-800 text-xs px-2 py-1 rounded-full font-bold">{t('reports.abc.badge_low')}</span>
          </div>
          <div className="mt-4 text-3xl font-mono font-bold text-red-600 dark:text-red-400">
            {stats.C.length} <span className="text-sm text-gray-500 font-sans">{t('reports.abc.items_count')}</span>
          </div>
          <p className="text-xs text-gray-500 mt-2">
            {t('reports.abc.advice_c')}
          </p>
        </div>
      </div>

      {/* График Парето */}
      <div className="bg-white dark:bg-gray-800 p-6 rounded-xl border border-gray-300 dark:border-gray-600 shadow-sm h-96">
        <h4 className="text-lg font-bold text-gray-800 dark:text-white mb-6">{t('reports.abc.chart_top20')}</h4>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{top: 0, right: 0, left: 20, bottom: 20}}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
            <XAxis dataKey="name" fontSize={10} angle={-45} textAnchor="end" interval={0} stroke="#888" />
            <YAxis yAxisId="left" stroke="#888" fontSize={12} tickFormatter={(val) => `${val/1000}k`} />
            <YAxis yAxisId="right" orientation="right" stroke="#82ca9d" unit="%" domain={[0, 100]} fontSize={12} />
            <Tooltip 
              contentStyle={{ backgroundColor: '#1E1E1E', border: 'none', borderRadius: '8px', color: '#fff' }}
              formatter={(val: number, name: string) => name === 'cumulativePercent' ? [`${val.toFixed(1)}%`, t('reports.abc.cum_percent')] : [formatCurrency(val), t('reports.abc.turnover_val')]}
              labelStyle={{ color: '#ccc' }}
            />
            <Legend />
            <Bar yAxisId="left" dataKey="consumptionValue" name={t('reports.abc.turnover_val')} fill="#4F46E5" radius={[4, 4, 0, 0]}>
              {chartData.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.category === 'A' ? '#10B981' : entry.category === 'B' ? '#F59E0B' : '#EF4444'} />
              ))}
            </Bar>
            <Line yAxisId="right" type="monotone" dataKey="cumulativePercent" name={t('reports.abc.cum_percent')} stroke="#82ca9d" strokeWidth={2} dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Детальная таблица */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-300 dark:border-gray-600 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-300 dark:border-gray-600">
          <h4 className="font-bold text-gray-800 dark:text-white">{t('reports.abc.table')}</h4>
        </div>
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800 text-xs uppercase text-gray-500 sticky top-0 z-10">
              <tr>
                <th className="py-3 px-4">{t('reports.abc.rank')}</th>
                <th className="py-3 px-4">{t('inventory.form.category')}</th>
                <th className="py-3 px-4">{t('inventory.table.name')}</th>
                <th className="py-3 px-4 text-right">{t('reports.abc.calc_turnover')}</th>
                <th className="py-3 px-4 text-right">{t('reports.abc.cum_percent')}</th>
                <th className="py-3 px-4 text-right">{t('reports.abc.current_stock_val')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-border dark:divide-dark-border">
              {analysisData.map((item, idx) => (
                <tr key={item.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30">
                  <td className="py-2 px-4 text-gray-500 font-mono">{idx + 1}</td>
                  <td className="py-2 px-4">
                    <span className={`inline-block w-6 h-6 rounded text-center leading-6 font-bold text-xs ${
                      item.category === 'A' ? 'bg-green-100 text-green-800' : 
                      item.category === 'B' ? 'bg-yellow-100 text-yellow-800' : 'bg-red-100 text-red-800'
                    }`}>
                      {item.category}
                    </span>
                  </td>
                  <td className="py-2 px-4 font-medium text-gray-800 dark:text-gray-200">
                    {item.name} <span className="text-xs text-gray-500 font-normal">({item.sku})</span>
                  </td>
                  <td className="py-2 px-4 text-right font-mono">
                    {formatCurrency(item.consumptionValue)}
                  </td>
                  <td className="py-2 px-4 text-right font-mono text-gray-500">
                    {item.cumulativePercent.toFixed(1)}%
                  </td>
                  <td className="py-2 px-4 text-right font-mono">
                    {formatCurrency(item.currentStockValue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
