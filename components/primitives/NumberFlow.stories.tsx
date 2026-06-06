import type { Meta, StoryObj } from '@storybook/react';
import { NumberFlow } from './NumberFlow';

const meta = {
  title: 'Primitives/NumberFlow',
  component: NumberFlow,
  tags: ['autodocs'],
  args: {
    value: 125000,
    previousValue: 119000,
    format: 'currency',
    currency: 'RUB',
  },
} satisfies Meta<typeof NumberFlow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const StateMatrix: Story = {
  render: () => (
    <div className="grid w-[620px] grid-cols-[140px_1fr] items-center gap-3 text-sm">
      <span className="text-[var(--text-2)]">Default</span>
      <NumberFlow value={125000} previousValue={125000} format="currency" currency="RUB" className="text-[var(--text-1)]" />

      <span className="text-[var(--text-2)]">Hover</span>
      <NumberFlow value={125000} previousValue={124500} format="currency" currency="RUB" className="text-[var(--text-1)] underline decoration-dotted" />

      <span className="text-[var(--text-2)]">Focus</span>
      <span className="inline-block rounded-[var(--radius-sm)] ring-2 ring-[var(--iris)] ring-offset-2 ring-offset-[var(--bg-canvas)]">
        <NumberFlow value={125000} previousValue={124000} format="currency" currency="RUB" className="px-1 text-[var(--text-1)]" />
      </span>

      <span className="text-[var(--text-2)]">Active</span>
      <NumberFlow value={132000} previousValue={125000} format="currency" currency="RUB" className="text-[var(--text-1)]" />

      <span className="text-[var(--text-2)]">Loading</span>
      <NumberFlow value={125000} previousValue={125000} format="currency" currency="RUB" className="animate-pulse text-[var(--text-2)]" />

      <span className="text-[var(--text-2)]">Disabled</span>
      <NumberFlow value={125000} previousValue={125000} format="currency" currency="RUB" className="opacity-40" />

      <span className="text-[var(--text-2)]">Error</span>
      <NumberFlow value={-25100} previousValue={-20000} format="currency" currency="RUB" className="text-[var(--coral)]" />

      <span className="text-[var(--text-2)]">Success</span>
      <NumberFlow value={25100} previousValue={20000} format="currency" currency="RUB" className="text-[var(--mint)]" />

      <span className="text-[var(--text-2)]">Empty</span>
      <NumberFlow value={0} previousValue={0} format="currency" currency="RUB" className="text-[var(--text-3)]" />
    </div>
  ),
};
