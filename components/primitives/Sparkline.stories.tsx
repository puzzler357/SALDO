import type { Meta, StoryObj } from '@storybook/react';
import { Sparkline } from './Sparkline';

const data = [
  { value: 110000, label: 'Mon' },
  { value: 125000, label: 'Tue' },
  { value: 118000, label: 'Wed' },
  { value: 132000, label: 'Thu' },
  { value: 145000, label: 'Fri' },
  { value: 138000, label: 'Sat' },
  { value: 152000, label: 'Sun' },
];

const meta = {
  title: 'Primitives/Sparkline',
  component: Sparkline,
  tags: ['autodocs'],
  args: {
    data,
    showTooltip: true,
  },
} satisfies Meta<typeof Sparkline>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const ToneMatrix: Story = {
  render: () => (
    <div className="grid w-[720px] gap-3">
      <Sparkline data={data} stroke="var(--iris)" showTooltip />
      <Sparkline data={data} stroke="var(--mint)" showTooltip />
      <Sparkline data={data} stroke="var(--amber)" showTooltip />
      <Sparkline data={data} stroke="var(--coral)" showTooltip />
      <Sparkline data={data} stroke="var(--plum)" showTooltip />
    </div>
  ),
};

export const StateMatrix: Story = {
  render: () => {
    const flatData = data.map(point => ({ ...point, value: 120000 }));
    const downData = data.map((point, index) => ({ ...point, value: 156000 - index * 4500 }));

    const states = [
      { label: 'Default', points: data, stroke: 'var(--iris)' },
      { label: 'Hover Ref', points: data, stroke: 'var(--iris)' },
      { label: 'Focus Ref', points: data, stroke: 'var(--iris)', className: 'ring-2 ring-[var(--iris)] rounded-md' },
      { label: 'Active Ref', points: data, stroke: 'var(--plum)' },
      { label: 'Loading', points: flatData, stroke: 'var(--text-3)', className: 'animate-pulse' },
      { label: 'Disabled', points: flatData, stroke: 'var(--text-3)', className: 'opacity-40' },
      { label: 'Error', points: downData, stroke: 'var(--coral)' },
      { label: 'Success', points: data, stroke: 'var(--mint)' },
      { label: 'Empty', points: [], stroke: 'var(--text-3)' },
    ];

    return (
      <div className="grid w-[960px] grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {states.map(state => (
          <div key={state.label} className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
            <p className="mb-2 text-xs text-[var(--text-2)]">{state.label}</p>
            {state.points.length ? (
              <Sparkline data={state.points} stroke={state.stroke} showTooltip className={state.className} />
            ) : (
              <p className="text-xs text-[var(--text-3)]">No data points</p>
            )}
          </div>
        ))}
      </div>
    );
  },
};
