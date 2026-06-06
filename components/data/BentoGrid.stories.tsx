import type { Meta, StoryObj } from '@storybook/react';
import { BentoGrid, BentoCell } from './BentoGrid';
import { KpiCard } from './KpiCard';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../primitives/Card';
import { Button } from '../primitives/Button';

const meta = {
  title: 'Data/BentoGrid',
  component: BentoGrid,
  tags: ['autodocs'],
} satisfies Meta<typeof BentoGrid>;

export default meta;
type Story = StoryObj<typeof meta>;

const sparkData = [5.8, 5.9, 6.0, 5.7, 5.9, 6.1, 6.2, 6.0, 6.3, 6.5, 6.4, 6.6, 6.7, 6.5, 6.8, 6.84];

export const CockpitLayout: Story = {
  render: () => (
    <div className="p-6 bg-[var(--bg-canvas)]">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 mb-3">
        <KpiCard label="Cash Position" value="6.84M" currency="€" delta={12.4} trend="vs. 30 days ago" accent="iris" spark={sparkData} />
        <KpiCard label="AR / DSO 28d" value="2.31M" currency="€" delta={-4.1} trend="DSO decreasing, good" accent="mint" spark={[2.6, 2.55, 2.5, 2.5, 2.45, 2.4, 2.42, 2.38, 2.36, 2.35, 2.32, 2.34, 2.31]} />
        <KpiCard label="AP / DPO 42d" value="1.78M" currency="€" delta={6.8} trend="Growing, normal" accent="amber" spark={[1.5, 1.55, 1.6, 1.62, 1.66, 1.7, 1.71, 1.74, 1.76, 1.78]} />
        <KpiCard label="Runway" value="14.2" currency="months" delta={2.1} trend="+0.3 mo/week" accent="plum" spark={[12.8, 13.0, 13.2, 13.5, 13.6, 13.8, 14.0, 14.1, 14.2]} />
      </div>

      <BentoGrid cols={12} gap={3}>
        <BentoCell span={8}>
          <Card surface="surface-1" className="h-full">
            <CardHeader>
              <div>
                <CardTitle>Cashflow Forecast</CardTitle>
                <CardDescription>7-day projection</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="h-40 flex items-center justify-center text-[var(--text-3)]">Chart placeholder</CardContent>
          </Card>
        </BentoCell>

        <BentoCell span={4}>
          <Card surface="surface-1" className="h-full">
            <CardHeader>
              <div>
                <CardTitle>Risk Radar</CardTitle>
                <CardDescription>Top exposures</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between text-sm"><span className="text-[var(--text-2)]">Liquidity</span><span>76/100</span></div>
              <div className="flex justify-between text-sm"><span className="text-[var(--text-2)]">Collections</span><span>62/100</span></div>
              <Button variant="secondary" size="sm" className="w-full mt-2">Open report</Button>
            </CardContent>
          </Card>
        </BentoCell>

        <BentoCell span={8}>
          <Card surface="surface-1" className="h-full">
            <CardHeader>
              <div>
                <CardTitle>AI Insights</CardTitle>
                <CardDescription>Actionable recommendations</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-3">
              {[1, 2, 3].map(i => (
                <div key={i} className="rounded-[var(--radius-lg)] border border-[var(--plum-soft)] bg-[var(--plum-soft)]/50 p-3">
                  <h4 className="text-sm font-semibold">Suggestion #{i}</h4>
                  <p className="text-xs text-[var(--text-2)] mt-1">Description of the AI insight.</p>
                  <Button variant="ai" size="sm" className="mt-3 w-full">View</Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </BentoCell>

        <BentoCell span={4}>
          <Card surface="surface-1" className="h-full">
            <CardHeader>
              <div>
                <CardTitle>Journal Ticker</CardTitle>
                <CardDescription>Live entries</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {['Payment received', 'Invoice posted', 'Expense recorded'].map((desc, i) => (
                <div key={i} className="flex items-center gap-2 text-xs">
                  <span className="h-2 w-2 rounded-full bg-[var(--mint)]" />
                  <span className="flex-1">{desc}</span>
                  <span className="text-[var(--text-3)]">Today</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </BentoCell>
      </BentoGrid>
    </div>
  ),
};
