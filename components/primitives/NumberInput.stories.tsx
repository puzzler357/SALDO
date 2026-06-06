import type { Meta, StoryObj } from '@storybook/react';
import { NumberInput } from './NumberInput';

const meta = {
  title: 'Primitives/NumberInput',
  component: NumberInput,
  tags: ['autodocs'],
  args: {
    label: 'Amount',
    placeholder: '0.00',
  },
} satisfies Meta<typeof NumberInput>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const ErrorState: Story = {
  args: {
    error: 'Amount must be greater than zero',
    value: '0',
  },
};

export const StateMatrix: Story = {
  render: () => {
    const states = [
      { label: 'Default', props: { label: 'Amount', placeholder: '0.00' } },
      { label: 'With Value', props: { label: 'Amount', value: '1250.50' } },
      { label: 'Required', props: { label: 'Amount', required: true, placeholder: 'Required' } },
      { label: 'Disabled', props: { label: 'Amount', value: '980', disabled: true } },
      { label: 'Read Only', props: { label: 'Amount', value: '1500', readOnly: true } },
      { label: 'Hint', props: { label: 'Amount', hint: 'Tax excluded', value: '120' } },
      {
        label: 'Error',
        props: { label: 'Amount', value: '0', error: 'Amount must be greater than zero' },
      },
      { label: 'Dense', props: { label: 'Qty', placeholder: '0', className: 'text-sm' } },
      {
        label: 'Large Number',
        props: { label: 'Annual Budget', value: '12450000.00', hint: 'RUB' },
      },
    ] as const;

    return (
      <div className="grid max-w-[980px] grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {states.map(state => (
          <div key={state.label} className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
            <p className="mb-2 text-xs text-[var(--text-2)]">{state.label}</p>
            <NumberInput {...state.props} />
          </div>
        ))}
      </div>
    );
  },
};
