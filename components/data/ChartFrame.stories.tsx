import type { Meta, StoryObj } from '@storybook/react';
import { LineChart, Line, XAxis, YAxis, Tooltip } from 'recharts';
import { ChartFrame, HORIZON_CHART_THEME } from './ChartFrame';

const data = [
  { label: 'Jan', value: 400 },
  { label: 'Feb', value: 300 },
  { label: 'Mar', value: 600 },
  { label: 'Apr', value: 800 },
  { label: 'May', value: 500 },
  { label: 'Jun', value: 700 },
];

const meta = {
  title: 'Data/ChartFrame',
  component: ChartFrame,
  tags: ['autodocs'],
} satisfies Meta<typeof ChartFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    title: 'Revenue trend',
    subtitle: 'Last 6 months',
    children: (
      <LineChart data={data}>
        <XAxis dataKey="label" stroke="var(--text-3)" fontSize={12} tickLine={false} />
        <YAxis stroke="var(--text-3)" fontSize={12} tickLine={false} axisLine={false} />
        <Tooltip
          contentStyle={{
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-hair)',
            background: 'var(--bg-elev)',
            backdropFilter: 'blur(24px)',
          }}
        />
        <Line type="monotone" dataKey="value" stroke="var(--iris)" strokeWidth={HORIZON_CHART_THEME.strokeWidth} dot={{ r: HORIZON_CHART_THEME.dotRadius, stroke: 'var(--iris)', strokeWidth: HORIZON_CHART_THEME.dotStrokeWidth }} />
      </LineChart>
    ),
  },
};

export const Empty: Story = {
  args: {
    title: 'No data yet',
    subtitle: 'Chart will appear once transactions are recorded',
    children: (
      <div className="flex h-40 items-center justify-center text-[var(--text-3)]">No data</div>
    ),
  },
};

const data2 = [
  { label: 'Q1', a: 500, b: 600 },
  { label: 'Q2', a: 700, b: 800 },
  { label: 'Q3', a: 650, b: 750 },
  { label: 'Q4', a: 900, b: 1000 },
];

export const MultiLine: Story = {
  args: {
    title: 'Revenue vs Expenses',
    subtitle: 'Quarterly comparison',
    children: (
      <LineChart data={data2}>
        <XAxis dataKey="label" stroke="var(--text-3)" fontSize={12} tickLine={false} />
        <YAxis stroke="var(--text-3)" fontSize={12} tickLine={false} axisLine={false} />
        <Tooltip
          contentStyle={{
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-hair)',
            background: 'var(--bg-elev)',
            backdropFilter: 'blur(24px)',
          }}
        />
        <Line type="monotone" dataKey="a" stroke="var(--iris)" strokeWidth={HORIZON_CHART_THEME.strokeWidth} dot={false} />
        <Line type="monotone" dataKey="b" stroke="var(--mint)" strokeWidth={HORIZON_CHART_THEME.strokeWidth} dot={false} />
      </LineChart>
    ),
  },
};
