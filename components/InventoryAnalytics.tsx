import React, { useMemo } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useAccounting } from '../context/AccountingContext';
import {
  ChartContainer,
  BarChartComponent,
  PieChartComponent,
  KPICard,
  COLORS,
} from './Charts';
import { Icon } from './Icons';
import { formatCurrency } from '../utils/formatters';

type ABCCategory = 'A' | 'B' | 'C';

interface InventoryMetrics {
  totalValue: number;
  totalItems: number;
  lowStock: number;
  outOfStock: number;
}

interface ABCItem {
  id: string;
  name: string;
  sku: string;
  quantity: number;
  value: number;
  percentage: number;
  cumulativePercentage: number;
  category: ABCCategory;
}

export const InventoryAnalytics: React.FC = () => {
  const { t } = useLanguage();

  // Stock comes from the accounting context, which is the single reader of the
  // inventory table; the live query this replaced watched an IndexedDB copy that
  // the posting code no longer writes to.
  const { inventory: items } = useAccounting();

  // Calculate inventory metrics
  const metrics = useMemo<InventoryMetrics>(() => {
    if (!items) return { totalValue: 0, totalItems: 0, lowStock: 0, outOfStock: 0 };

    const totalValue = items.reduce((sum, item) => sum + item.quantity * item.averageCost, 0);
    const totalItems = items.length;
    const lowStock = items.filter((item) => item.quantity <= 10).length;
    const outOfStock = items.filter((item) => item.quantity === 0).length;

    return {
      totalValue,
      totalItems,
      lowStock,
      outOfStock,
    };
  }, [items]);

  // ABC Analysis
  const abcAnalysis = useMemo<ABCItem[]>(() => {
    if (!items) return [];

    // Calculate item values and sort by value descending
    const itemsWithValue = items
      .map((item) => ({
        id: item.id,
        name: item.name,
        sku: item.sku,
        quantity: item.quantity,
        value: item.quantity * item.averageCost,
      }))
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);

    const totalValue = itemsWithValue.reduce((sum, item) => sum + item.value, 0);

    // Calculate cumulative percentages and assign categories
    let cumulative = 0;
    return itemsWithValue.map((item) => {
      const percentage = (item.value / totalValue) * 100;
      cumulative += percentage;

      const category: ABCCategory =
        cumulative <= 80 ? 'A' : cumulative <= 95 ? 'B' : 'C';

      return {
        ...item,
        percentage,
        cumulativePercentage: cumulative,
        category,
      };
    });
  }, [items]);

  // ABC Summary
  const abcSummary = useMemo(() => {
    const summary = { A: 0, B: 0, C: 0 };
    abcAnalysis.forEach((item) => {
      summary[item.category] += item.value;
    });
    return [
      { name: 'A (High Value)', value: summary.A, color: COLORS.success },
      { name: 'B (Medium Value)', value: summary.B, color: COLORS.warning },
      { name: 'C (Low Value)', value: summary.C, color: COLORS.danger },
    ];
  }, [abcAnalysis]);

  // Category distribution
  const categoryDistribution = useMemo(() => {
    if (!items) return [];

    const categoryMap = new Map<string, { count: number; value: number }>();

    items.forEach((item) => {
      const category = item.category || 'Uncategorized';
      const existing = categoryMap.get(category) || { count: 0, value: 0 };
      categoryMap.set(category, {
        count: existing.count + 1,
        value: existing.value + item.quantity * item.averageCost,
      });
    });

    return Array.from(categoryMap.entries())
      .map(([name, data]) => ({
        name,
        [t('items')]: data.count,
        [t('value')]: data.value,
      }))
      .sort((a, b) => (b[t('value')] as number) - (a[t('value')] as number));
  }, [items, t]);

  // Top items by value
  const topItemsByValue = useMemo(() => {
    if (!items) return [];

    return items
      .map(item => ({
        name: item.name,
        value: item.quantity * item.averageCost
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  }, [items]);

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          title={t('totalInventoryValue')}
          value={metrics.totalValue}
          currency
          color="primary"
          icon={<Icon name="package" size={24} />}
        />
        <KPICard
          title={t('totalItems')}
          value={metrics.totalItems}
          color="success"
          icon={<Icon name="box" size={24} />}
        />
        <KPICard
          title={t('lowStock')}
          value={metrics.lowStock}
          color="warning"
          icon={<Icon name="alert-triangle" size={24} />}
        />
        <KPICard
          title={t('outOfStock')}
          value={metrics.outOfStock}
          color="danger"
          icon={<Icon name="x-circle" size={24} />}
        />
      </div>

      {/* ABC Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartContainer title={t('abcAnalysis')}>
          <PieChartComponent data={abcSummary} currency innerRadius={50} />
        </ChartContainer>

        <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-4 shadow-sm">
          <h3 className="mb-4 text-lg font-semibold text-[var(--text-1)]">{t('abcBreakdown')}</h3>
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-lg border border-[color:rgba(50,178,130,0.35)] bg-[color:rgba(50,178,130,0.12)] p-3">
              <div>
                <div className="font-semibold text-[var(--mint)]">
                  Category A
                </div>
                <div className="text-sm text-[var(--text-2)]">
                  {abcAnalysis.filter((i) => i.category === 'A').length} items (
                  {abcAnalysis.length > 0 ? ((abcAnalysis.filter((i) => i.category === 'A').length / abcAnalysis.length) * 100).toFixed(1) : 0}%)
                </div>
              </div>
              <div className="text-right">
                <div className="font-bold text-[var(--mint)]">
                  {formatCurrency(abcSummary[0]?.value || 0)}
                </div>
                <div className="text-sm text-[var(--text-2)]">~80% of value</div>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-[color:rgba(245,158,11,0.35)] bg-[color:rgba(245,158,11,0.12)] p-3">
              <div>
                <div className="font-semibold text-[var(--amber)]">
                  Category B
                </div>
                <div className="text-sm text-[var(--text-2)]">
                  {abcAnalysis.filter((i) => i.category === 'B').length} items (
                  {abcAnalysis.length > 0 ? ((abcAnalysis.filter((i) => i.category === 'B').length / abcAnalysis.length) * 100).toFixed(1) : 0}%)
                </div>
              </div>
              <div className="text-right">
                <div className="font-bold text-[var(--amber)]">
                  {formatCurrency(abcSummary[1]?.value || 0)}
                </div>
                <div className="text-sm text-[var(--text-2)]">~15% of value</div>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-[color:rgba(255,111,97,0.35)] bg-[color:rgba(255,111,97,0.12)] p-3">
              <div>
                <div className="font-semibold text-[var(--coral)]">
                  Category C
                </div>
                <div className="text-sm text-[var(--text-2)]">
                  {abcAnalysis.filter((i) => i.category === 'C').length} items (
                  {abcAnalysis.length > 0 ? ((abcAnalysis.filter((i) => i.category === 'C').length / abcAnalysis.length) * 100).toFixed(1) : 0}%)
                </div>
              </div>
              <div className="text-right">
                <div className="font-bold text-[var(--coral)]">
                  {formatCurrency(abcSummary[2]?.value || 0)}
                </div>
                <div className="text-sm text-[var(--text-2)]">~5% of value</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Top Items by Value */}
      <ChartContainer title={t('topItemsByValue')}>
        <BarChartComponent
          data={topItemsByValue}
          bars={[{ dataKey: 'value', name: t('value'), color: COLORS.primary }]}
        />
      </ChartContainer>

      {/* Category Distribution */}
      <ChartContainer title={t('inventoryByCategory')}>
        <BarChartComponent
          data={categoryDistribution}
          bars={[
            { dataKey: t('items'), name: t('itemCount'), color: COLORS.primary },
            { dataKey: t('value'), name: t('totalValue'), color: COLORS.success },
          ]}
        />
      </ChartContainer>
    </div>
  );
};
