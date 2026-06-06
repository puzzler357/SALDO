import type { Meta, StoryObj } from '@storybook/react';
import { Spinner } from './Spinner';

const meta = {
  title: 'Primitives/Spinner',
  component: Spinner,
  tags: ['autodocs'],
  args: {
    size: 'md',
  },
} satisfies Meta<typeof Spinner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const Sizes: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <Spinner size="xs" />
      <Spinner size="sm" />
      <Spinner size="md" />
      <Spinner size="lg" />
    </div>
  ),
};

export const StateMatrix: Story = {
  render: () => {
    const states = [
      { label: 'XS / Default', size: 'xs' as const, className: '' },
      { label: 'SM / Default', size: 'sm' as const, className: '' },
      { label: 'MD / Default', size: 'md' as const, className: '' },
      { label: 'LG / Default', size: 'lg' as const, className: '' },
      { label: 'Primary', size: 'md' as const, className: 'text-[var(--iris)]' },
      { label: 'Success', size: 'md' as const, className: 'text-[var(--mint)]' },
      { label: 'Warning', size: 'md' as const, className: 'text-[var(--amber)]' },
      { label: 'Danger', size: 'md' as const, className: 'text-[var(--coral)]' },
      { label: 'Muted', size: 'md' as const, className: 'text-[var(--text-3)]' },
    ];

    return (
      <div className="grid max-w-[820px] grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {states.map(state => (
          <div key={state.label} className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
            <Spinner size={state.size} className={state.className} />
            <p className="text-xs text-[var(--text-2)]">{state.label}</p>
          </div>
        ))}
      </div>
    );
  },
};
