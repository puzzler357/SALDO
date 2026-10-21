import { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../../components/primitives/Button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../components/primitives/Card';
import { Badge } from '../../components/primitives/Badge';
import { KpiCard } from '../../components/data/KpiCard';
import { BentoGrid, BentoCell } from '../../components/data/BentoGrid';
import { Status } from '../../components/primitives/Status';
import { HORIZON_CHART_THEME } from '../../components/data/ChartFrame';
import { formatISODate } from '../../utils/dates';

/* ─── Spark data ─── */
const cashSpark    = [5.8,5.9,6.0,5.7,5.9,6.1,6.2,6.0,6.3,6.5,6.4,6.6,6.7,6.5,6.8,6.84];
const arSpark      = [2.6,2.55,2.5,2.5,2.45,2.4,2.42,2.38,2.36,2.35,2.32,2.34,2.31];
const apSpark      = [1.5,1.55,1.6,1.62,1.66,1.7,1.71,1.74,1.76,1.78];
const runwaySpark  = [12.8,13.0,13.2,13.5,13.6,13.8,14.0,14.1,14.2];

const forecastData = [
  { label: 'Mon', value: 102000 },
  { label: 'Tue', value: 108500 },
  { label: 'Wed', value: 111200 },
  { label: 'Thu', value: 109400 },
  { label: 'Fri', value: 118800 },
  { label: 'Sat', value: 122300 },
  { label: 'Sun', value: 126900 },
];

/* ─── Risk bar ─── */
function RiskBar({ label, score, max = 100 }: { label: string; score: number; max?: number }) {
  const pct = Math.round((score / max) * 100);
  const color =
    pct >= 75 ? 'var(--mint)' : pct >= 55 ? 'var(--amber)' : 'var(--coral)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 13, color: 'var(--text-2)' }}>{label}</span>
        <span
          style={{
            fontSize: 12,
            fontFamily: 'var(--font-mono)',
            fontWeight: 600,
            color,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {score}/{max}
        </span>
      </div>
      <div
        style={{
          height: 5,
          borderRadius: 999,
          background: 'var(--bg-sunken)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            borderRadius: 999,
            background: color,
            transition: 'width 600ms var(--ease-emphatic)',
          }}
        />
      </div>
    </div>
  );
}

/* ─── Custom Recharts tooltip ─── */
function ForecastTooltip({ active, payload, label }: {
  active?: boolean;
  payload?: { value: number }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div
      style={{
        background: 'var(--bg-elev)',
        border: '1px solid var(--border-hair)',
        borderRadius: 'var(--radius-md)',
        padding: '8px 12px',
        boxShadow: 'var(--shadow-md)',
        fontSize: 13,
      }}
    >
      <div style={{ color: 'var(--text-3)', marginBottom: 2, fontSize: 11 }}>{label}</div>
      <div style={{ color: 'var(--iris)', fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
        {payload[0].value.toLocaleString('ru-RU')} TMT
      </div>
    </div>
  );
}

export function Cockpit() {
  const navigate = useNavigate();
  const { accounts, invoices, bills, transactions, settings } = useAccounting();
  const { t } = useLanguage();
  const [chartsReady, setChartsReady] = useState(false);

  useEffect(() => {
    // Отложенный рендер графиков для получения размеров контейнеров
    const timer = setTimeout(() => setChartsReady(true), 0);
    return () => clearTimeout(timer);
  }, []);

  const convertToBase = (amount: number, currency?: string) => {
    if (!currency || currency === 'TMT') return amount;
    const rate = settings.exchangeRates?.[currency] || 1;
    return amount * rate;
  };

  const metrics = useMemo(() => {
    const cashPosition = accounts
      .filter(a => a.type === 'ASSET')
      .reduce((s, a) => s + convertToBase(a.balance, a.currency), 0);

    const receivables = invoices
      .filter(i => i.status === 'POSTED')
      .reduce((s, i) => s + i.total, 0);

    const payables = bills
      .filter(b => b.status === 'POSTED')
      .reduce((s, b) => s + b.total, 0);

    const sixMonthExpenses = transactions
      .filter(tx => {
        const account = accounts.find(a => a.id === tx.debitAccountId);
        return account?.type === 'EXPENSE';
      })
      .reduce((s, tx) => s + tx.amount, 0);

    const avgMonthlyExpenses = sixMonthExpenses > 0 ? sixMonthExpenses / 6 : 1;
    const runwayMonths = cashPosition / avgMonthlyExpenses;

    return { cashPosition, receivables, payables, runwayMonths };
  }, [accounts, bills, invoices, settings.exchangeRates, transactions]);

  const recentJournal = useMemo(
    () => [...transactions].sort((a, b) => +new Date(b.date) - +new Date(a.date)).slice(0, 6),
    [transactions],
  );

  const aiCards = [
    {
      id: 'ai-1',
      title: t('cockpit.collection_risk'),
      body: t('cockpit.collection_risk_desc', { count: 3, days: 21 }),
      action: () => navigate('/invoices'),
      actionLabel: t('cockpit.open_invoices'),
    },
    {
      id: 'ai-2',
      title: t('cockpit.expense_anomaly'),
      body: t('cockpit.expense_anomaly_desc', { percent: 14, weeks: 8 }),
      action: () => navigate('/reports'),
      actionLabel: t('cockpit.view_report'),
    },
    {
      id: 'ai-3',
      title: t('cockpit.payroll_due'),
      body: t('cockpit.payroll_due_desc'),
      action: () => navigate('/payroll'),
      actionLabel: t('cockpit.open_payroll'),
    },
  ];

  return (
    <div className="space-y-4 p-4 md:space-y-6 md:p-6">
      {/* KPI row */}
      <section className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label={t('cockpit.cash_position')}
          value={metrics.cashPosition}
          currency="TMT"
          delta={12.4}
          trend={t('cockpit.vs_30_days')}
          accent="iris"
          spark={cashSpark}
        />
        <KpiCard
          label={t('cockpit.ar_dso')}
          value={metrics.receivables}
          currency="TMT"
          delta={-4.1}
          trend={t('cockpit.dso_decreasing')}
          accent="mint"
          spark={arSpark}
        />
        <KpiCard
          label={t('cockpit.ap_dpo')}
          value={metrics.payables}
          currency="TMT"
          delta={6.8}
          trend={t('cockpit.growing_norm')}
          accent="amber"
          spark={apSpark}
        />
        <KpiCard
          label={t('cockpit.runway')}
          value={metrics.runwayMonths.toFixed(1)}
          currency={t('cockpit.months')}
          delta={2.1}
          trend={t('cockpit.months_per_week', { delta: '0.3' })}
          accent="plum"
          spark={runwaySpark}
        />
      </section>

      {/* Bento grid */}
      <BentoGrid cols={12} gap={3}>
        {/* Cashflow Forecast — span 8 */}
        <BentoCell span={8} spanMd={12} spanSm={12}>
          <Card surface="surface-1" className="h-full">
            <CardHeader>
              <div>
                <CardTitle>{t('cockpit.cashflow_forecast')}</CardTitle>
                <CardDescription>{t('cockpit.7day_projection')}</CardDescription>
              </div>
              <div className="flex gap-2">
                <Badge variant="success">{t('cockpit.stable')}</Badge>
                <Badge variant="outline">+4.8%</Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div style={{ width: '100%', height: 160, minHeight: 160, position: 'relative' }}>
                {chartsReady && (
                  <ResponsiveContainer width="100%" height={160}>
                <AreaChart
                  data={forecastData}
                  margin={{ top: 4, right: 4, bottom: 0, left: 0 }}
                >
                  <defs>
                    <linearGradient id="cashGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--iris)" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="var(--iris)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke={HORIZON_CHART_THEME.gridStroke}
                    strokeDasharray={HORIZON_CHART_THEME.gridStrokeDasharray}
                    strokeOpacity={0.35}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: 'var(--text-3)', fontFamily: 'var(--font-sans)' }}
                    axisLine={false}
                    tickLine={false}
                    dy={4}
                  />
                  <YAxis
                    hide
                    domain={['dataMin - 5000', 'dataMax + 5000']}
                  />
                  <Tooltip
                    content={<ForecastTooltip />}
                    cursor={{ stroke: 'var(--border-strong)', strokeWidth: 1, strokeDasharray: '3 3' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke="var(--iris)"
                    strokeWidth={HORIZON_CHART_THEME.strokeWidth}
                    fill="url(#cashGrad)"
                    dot={false}
                    activeDot={{
                      r: HORIZON_CHART_THEME.dotRadius,
                      fill: 'var(--iris)',
                      stroke: 'var(--bg-surface)',
                      strokeWidth: HORIZON_CHART_THEME.dotStrokeWidth + 1,
                    }}
                  />
                </AreaChart>
              </ResponsiveContainer>
                )}
              </div>
            </CardContent>
          </Card>
        </BentoCell>

        {/* Risk Radar — span 4 */}
        <BentoCell span={4} spanMd={6} spanSm={12}>
          <Card surface="surface-1" className="h-full">
            <CardHeader>
              <div>
                <CardTitle>{t('cockpit.risk_radar')}</CardTitle>
                <CardDescription>{t('cockpit.top_exposures')}</CardDescription>
              </div>
              <Badge variant="warning">{t('cockpit.alerts', { count: 3 })}</Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              <RiskBar label={t('cockpit.liquidity')} score={76} />
              <RiskBar label={t('cockpit.collections')} score={62} />
              <RiskBar label={t('cockpit.payables_pressure')} score={58} />
              <Button
                variant="secondary"
                size="sm"
                className="mt-2 w-full"
                onClick={() => navigate('/reports')}
              >
                {t('cockpit.open_risk_report')}
              </Button>
            </CardContent>
          </Card>
        </BentoCell>

        {/* AI Insights — span 12 (full width) */}
        <BentoCell span={12} spanMd={12} spanSm={12}>
          <Card surface="surface-1" className="h-full">
            <CardHeader>
              <div>
                <CardTitle>{t('cockpit.ai_insights')}</CardTitle>
                <CardDescription>{t('cockpit.actionable_only')}</CardDescription>
              </div>
              <Badge variant="ai">AI</Badge>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {aiCards.map(card => (
                <div
                  key={card.id}
                  style={{
                    borderRadius: 'var(--radius-lg)',
                    border: '1px solid var(--plum-soft)',
                    background: 'color-mix(in srgb, var(--plum-soft) 40%, transparent)',
                    padding: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    minHeight: '140px',
                  }}
                >
                  <h4 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)', marginBottom: 6, wordWrap: 'break-word' }}>
                    {card.title}
                  </h4>
                  <p style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.5, marginBottom: 10, flex: 1, wordWrap: 'break-word' }}>
                    {card.body}
                  </p>
                  <Button variant="ai" size="sm" className="w-full" onClick={card.action}>
                    {card.actionLabel}
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </BentoCell>

        {/* Journal Ticker — span 6 */}
        <BentoCell span={6} spanMd={12} spanSm={12}>
          <Card surface="surface-1" className="h-full">
            <CardHeader>
              <div>
                <CardTitle>{t('cockpit.journal_ticker')}</CardTitle>
                <CardDescription>{t('cockpit.recent_entries')}</CardDescription>
              </div>
              <Status tone="success">{t('cockpit.live')}</Status>
            </CardHeader>
            <CardContent className="space-y-1 overflow-hidden">
              {recentJournal.length ? (
                recentJournal.map((tx, i) => (
                  <button
                    key={`${tx.id}_${i}`}
                    onClick={() => navigate('/accounting')}
                    style={{
                      display: 'flex',
                      width: '100%',
                      alignItems: 'flex-start',
                      gap: 8,
                      padding: '6px 8px',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid transparent',
                      background: 'none',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'background var(--dur-fast), border-color var(--dur-fast)',
                      minWidth: 0,
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'var(--bg-sunken)';
                      e.currentTarget.style.borderColor = 'var(--border-hair)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = '';
                      e.currentTarget.style.borderColor = 'transparent';
                    }}
                  >
                    <span
                      style={{
                        marginTop: 5,
                        width: 7,
                        height: 7,
                        flexShrink: 0,
                        borderRadius: '50%',
                        background: 'var(--mint)',
                        animation: 'pulse 2s ease-in-out infinite',
                      }}
                    />
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span
                        style={{
                          display: 'block',
                          fontSize: 12,
                          color: 'var(--text-1)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {tx.description}
                      </span>
                      <span style={{ display: 'block', fontSize: 11, color: 'var(--text-3)' }}>
                        {formatISODate(tx.date)}
                      </span>
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-2)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {tx.amount.toLocaleString('ru-RU')}
                    </span>
                  </button>
                ))
              ) : (
                <p style={{ fontSize: 12, color: 'var(--text-3)', padding: '8px 0' }}>No journal entries yet.</p>
              )}
            </CardContent>
          </Card>
        </BentoCell>
      </BentoGrid>
    </div>
  );
};
