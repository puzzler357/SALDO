import type { Meta, StoryObj } from '@storybook/react';
import { KpiCard } from './KpiCard';

const meta = {
  title: 'Data/KpiCard',
  component: KpiCard,
  tags: ['autodocs'],
} satisfies Meta<typeof KpiCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const sparkData = [5.8, 5.9, 6.0, 5.7, 5.9, 6.1, 6.2, 6.0, 6.3, 6.5, 6.4, 6.6, 6.7, 6.5, 6.8, 6.84];

export const Compact: Story = {
  args: {
    label: 'Today revenue',
    value: '12 450',
    currency: '€',
    delta: 8.3,
    accent: 'mint',
    variant: 'compact',
  },
};

export const Default: Story = {
  args: {
    label: 'Cash Position',
    value: '6.84M',
    currency: '€',
    delta: 12.4,
    trend: 'vs. 30 days ago',
    accent: 'iris',
    spark: sparkData,
    variant: 'default',
  },
};

export const Expanded: Story = {
  args: {
    label: 'AR · DSO 28d',
    value: '2.31M',
    currency: '€',
    delta: -4.1,
    trend: 'DSO decreasing, good',
    accent: 'mint',
    spark: [2.6, 2.55, 2.5, 2.5, 2.45, 2.4, 2.42, 2.38, 2.36, 2.35, 2.32, 2.34, 2.31],
    variant: 'expanded',
    secondaryMetrics: [
      { label: 'Avg. invoice', value: '2 340 €' },
      { label: 'Top customer', value: 'Altyn Asyr' },
    ],
  },
};

export const Negative: Story = {
  args: {
    label: 'AP · DPO 42d',
    value: '1.78M',
    currency: '€',
    delta: -6.8,
    trend: 'Payables decreasing',
    accent: 'amber',
    spark: [1.9, 1.88, 1.85, 1.82, 1.8, 1.78],
    variant: 'default',
  },
};

export const Ai: Story = {
  args: {
    label: 'Runway',
    value: '14.2',
    currency: 'months',
    delta: 2.1,
    trend: '+0.3 weeks since last check',
    accent: 'plum',
    spark: [12.8, 13.0, 13.2, 13.5, 13.6, 13.8, 14.0, 14.1, 14.2],
    variant: 'expanded',
    secondaryMetrics: [
      { label: 'Monthly burn', value: '482K €' },
      { label: 'Forecast', value: 'Jan 2026' },
    ],
  },
};

export const StateMatrix: Story = {
  args: {
    label: 'Cash Position',
    value: '6.84M',
    currency: '€',
  },
  render: () => (
    <div className="grid max-w-[980px] grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
      <KpiCard label="Default" value="1.2M" currency="€" delta={5.2} accent="iris" />
      <KpiCard label="Hover / Lift" value="3.4M" currency="€" delta={-2.1} accent="coral" className="shadow-lg -translate-y-0.5" />
      <KpiCard label="Active / Pressed" value="890K" currency="€" accent="mint" className="scale-[0.98]" />
      <KpiCard label="Loading" value="—" currency="€" accent="amber" />
      <KpiCard label="Error" value="N/A" currency="€" accent="coral" delta={undefined} trend="Data fetch failed" />
      <KpiCard label="Success" value="5.1M" currency="€" delta={18.3} accent="mint" />
      <KpiCard label="Empty" value="0" currency="€" accent="iris" trend="No transactions this period" />
      <KpiCard label="AI" value="92%" currency="accuracy" delta={3.5} accent="plum" variant="compact" />
    </div>
  ),
};