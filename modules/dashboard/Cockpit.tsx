import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../../components/primitives/Button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../components/primitives/Card';
import { Badge } from '../../components/primitives/Badge';
import { KpiCard } from '../../components/data/KpiCard';
import { BentoGrid, BentoCell } from '../../components/data/BentoGrid';
import { Status } from '../../components/primitives/Status';

const cashSpark = [5.8, 5.9, 6.0, 5.7, 5.9, 6.1, 6.2, 6.0, 6.3, 6.5, 6.4, 6.6, 6.7, 6.5, 6.8, 6.84];
const arSpark = [2.6, 2.55, 2.5, 2.5, 2.45, 2.4, 2.42, 2.38, 2.36, 2.35, 2.32, 2.34, 2.31];
const apSpark = [1.5, 1.55, 1.6, 1.62, 1.66, 1.7, 1.71, 1.74, 1.76, 1.78];
const runwaySpark = [12.8, 13.0, 13.2, 13.5, 13.6, 13.8, 14.0, 14.1, 14.2];
const forecastSpark = [
  { label: 'Mon', value: 102000 },
  { label: 'Tue', value: 108500 },
  { label: 'Wed', value: 111200 },
  { label: 'Thu', value: 109400 },
  { label: 'Fri', value: 118800 },
  { label: 'Sat', value: 122300 },
  { label: 'Sun', value: 126900 },
];

export function Cockpit() {
  const navigate = useNavigate();
  const { accounts, invoices, bills, transactions, settings } = useAccounting();
  const { t } = useLanguage();

  const convertToBase = (amount: number, currency?: string) => {
    if (!currency || currency === 'TMT') return amount;
    const rate = settings.exchangeRates?.[currency] || 1;
    return amount * rate;
  };

  const metrics = useMemo(() => {
    const cashPosition = accounts
      .filter(account => account.type === 'ASSET')
      .reduce((sum, account) => sum + convertToBase(account.balance, account.currency), 0);

    const receivables = invoices
      .filter(invoice => invoice.status === 'POSTED')
      .reduce((sum, invoice) => sum + invoice.total, 0);

    const payables = bills
      .filter(bill => bill.status === 'POSTED')
      .reduce((sum, bill) => sum + bill.total, 0);

    const sixMonthExpenses = transactions
      .filter(tx => {
        const account = accounts.find(a => a.id === tx.debitAccountId);
        return account?.type === 'EXPENSE';
      })
      .reduce((sum, tx) => sum + tx.amount, 0);

    const avgMonthlyExpenses = sixMonthExpenses > 0 ? sixMonthExpenses / 6 : 1;
    const runwayMonths = cashPosition / avgMonthlyExpenses;

    return {
      cashPosition,
      receivables,
      payables,
      runwayMonths,
    };
  }, [accounts, bills, invoices, settings.exchangeRates, transactions]);

  const recentJournal = useMemo(
    () => [...transactions].sort((a, b) => +new Date(b.date) - +new Date(a.date)).slice(0, 6),
    [transactions]
  );

  const aiCards = [
    {
      id: 'ai-1',
      title: 'Collection risk on receivables',
      body: '3 invoices are overdue more than 21 days. Consider sending reminders today.',
      action: () => navigate('/invoices'),
      actionLabel: 'Open invoices',
    },
    {
      id: 'ai-2',
      title: 'Expense anomaly detected',
      body: 'Utilities spend is 14% above the 8-week baseline in one warehouse.',
      action: () => navigate('/reports'),
      actionLabel: 'View report',
    },
    {
      id: 'ai-3',
      title: 'Payroll due tomorrow',
      body: 'One payroll cycle is pending approval before EOD.',
      action: () => navigate('/payroll'),
      actionLabel: 'Open payroll',
    },
  ];

  return (
    <div className="space-y-4 p-4 md:space-y-6 md:p-6">
      {/* KPI row — 4 KpiCards */}
      <section className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Cash Position"
          value={metrics.cashPosition}
          currency="TMT"
          delta={12.4}
          trend="vs. 30 days ago"
          accent="iris"
          spark={cashSpark}
        />
        <KpiCard
          label="AR / DSO 28d"
          value={metrics.receivables}
          currency="TMT"
          delta={-4.1}
          trend="DSO decreasing, good"
          accent="mint"
          spark={arSpark}
        />
        <KpiCard
          label="AP / DPO 42d"
          value={metrics.payables}
          currency="TMT"
          delta={6.8}
          trend="Growing, within norm"
          accent="amber"
          spark={apSpark}
        />
        <KpiCard
          label="Runway"
          value={metrics.runwayMonths.toFixed(1)}
          currency="months"
          delta={2.1}
          trend="+0.3 months per week"
          accent="plum"
          spark={runwaySpark}
        />
      </section>

      {/* Bento grid: 12 columns */}
      <BentoGrid cols={12} gap={3}>
        {/* Cashflow Forecast — span 8 */}
        <BentoCell span={8} spanMd={12} spanSm={12}>
          <Card surface="surface-1" className="h-full">
            <CardHeader>
              <div>
                <CardTitle>Cashflow Forecast</CardTitle>
                <CardDescription>7-day projection</CardDescription>
              </div>
              <div className="flex gap-2">
                <Badge variant="success">Stable</Badge>
                <Badge variant="outline">+4.8%</Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex h-40 items-center justify-center text-sm text-[var(--text-3)]">
                Sparkline · 7-day forecast
              </div>
            </CardContent>
          </Card>
        </BentoCell>

        {/* Risk Radar — span 4 */}
        <BentoCell span={4} spanMd={6} spanSm={12}>
          <Card surface="surface-1" className="h-full">
            <CardHeader>
              <div>
                <CardTitle>Risk Radar</CardTitle>
                <CardDescription>Top exposures</CardDescription>
              </div>
              <Badge variant="warning">3 alerts</Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[var(--text-2)]">Liquidity</span>
                <span className="tabular-nums">76/100</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-[var(--text-2)]">Collections</span>
                <span className="tabular-nums">62/100</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-[var(--text-2)]">Payables pressure</span>
                <span className="tabular-nums">58/100</span>
              </div>
              <Button variant="secondary" size="sm" className="mt-2 w-full" onClick={() => navigate('/reports')}>
                Open risk report
              </Button>
            </CardContent>
          </Card>
        </BentoCell>

        {/* AI Insights — span 8 */}
        <BentoCell span={8} spanMd={12} spanSm={12}>
          <Card surface="surface-1" className="h-full">
            <CardHeader>
              <div>
                <CardTitle>AI Insights</CardTitle>
                <CardDescription>Actionable recommendations only</CardDescription>
              </div>
              <Badge variant="ai">AI</Badge>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-3">
              {aiCards.map(card => (
                <div
                  key={card.id}
                  className="rounded-[var(--radius-lg)] border border-[var(--plum-soft)] bg-[var(--plum-soft)]/50 p-3"
                >
                  <h4 className="text-sm font-semibold text-[var(--text-1)]">{card.title}</h4>
                  <p className="mt-1 text-xs text-[var(--text-2)]">{card.body}</p>
                  <Button variant="ai" size="sm" className="mt-3 w-full" onClick={card.action}>
                    {card.actionLabel}
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </BentoCell>

        {/* Journal Ticker — span 4 */}
        <BentoCell span={4} spanMd={6} spanSm={12}>
          <Card surface="surface-1" className="h-full">
            <CardHeader>
              <div>
                <CardTitle>Journal Ticker</CardTitle>
                <CardDescription>Recent entries</CardDescription>
              </div>
              <Status tone="success">Live</Status>
            </CardHeader>
            <CardContent className="space-y-2">
              {recentJournal.length ? (
                recentJournal.map(tx => (
                  <button
                    key={tx.id}
                    onClick={() => navigate('/accounting')}
                    className="flex w-full items-start gap-2 rounded-[var(--radius-md)] border border-transparent px-2 py-1.5 text-left transition-colors hover:border-[var(--border-hair)] hover:bg-[var(--bg-sunken)]"
                  >
                    <span className="mt-1 h-2 w-2 shrink-0 animate-pulse rounded-full bg-[var(--mint)]" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs text-[var(--text-1)]">{tx.description}</span>
                      <span className="block text-[11px] text-[var(--text-3)]">
                        {new Date(tx.date).toLocaleDateString()}
                      </span>
                    </span>
                    <span className="text-xs tabular-nums text-[var(--text-2)]">
                      {tx.amount.toLocaleString('ru-RU')}
                    </span>
                  </button>
                ))
              ) : (
                <p className="text-xs text-[var(--text-3)]">No journal entries yet.</p>
              )}
            </CardContent>
          </Card>
        </BentoCell>
      </BentoGrid>
    </div>
  );
}
