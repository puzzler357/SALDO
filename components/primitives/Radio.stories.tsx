import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { RadioField, RadioGroup } from './Radio';

const meta = {
  title: 'Primitives/Radio',
  component: RadioGroup,
  tags: ['autodocs'],
} satisfies Meta<typeof RadioGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: () => {
    const [value, setValue] = useState('monthly');
    return (
      <RadioGroup value={value} onValueChange={setValue} className="grid gap-2">
        <RadioField value="monthly" label="Monthly" description="Standard cycle" />
        <RadioField value="quarterly" label="Quarterly" description="Management cycle" />
      </RadioGroup>
    );
  },
};

export const StateMatrix: Story = {
  render: () => {
    const states = [
      { label: 'Default', value: 'monthly' },
      { label: 'Hover Ref', value: 'quarterly' },
      { label: 'Focus Ref', value: 'monthly', focusRef: true },
      { label: 'Active Ref', value: 'quarterly' },
      { label: 'Loading', value: 'monthly', loading: true },
      { label: 'Disabled', value: 'monthly', disabled: true },
      { label: 'Error', value: 'quarterly', error: true },
      { label: 'Success', value: 'monthly', success: true },
      { label: 'Empty', value: '' },
    ];

    return (
      <div className="grid max-w-[980px] grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {states.map(state => (
          <div key={state.label} className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
            <p className="mb-2 text-xs text-[var(--text-2)]">{state.label}</p>
            <RadioGroup value={state.value} onValueChange={() => undefined} className="grid gap-2">
              <RadioField
                value="monthly"
                label="Monthly"
                description={state.loading ? 'Loading options...' : 'Standard cycle'}
                disabled={Boolean(state.disabled)}
                className={state.focusRef ? 'ring-2 ring-[var(--iris)] ring-offset-2 ring-offset-[var(--bg-canvas)] rounded-md p-1' : undefined}
              />
              <RadioField value="quarterly" label="Quarterly" description="Management cycle" disabled={Boolean(state.disabled)} />
            </RadioGroup>
            {state.error ? <p className="mt-2 text-xs text-[var(--coral)]">Selection required</p> : null}
            {state.success ? <p className="mt-2 text-xs text-[var(--mint)]">Selection saved</p> : null}
            {state.label === 'Empty' ? <p className="mt-2 text-xs text-[var(--text-3)]">No option selected</p> : null}
          </div>
        ))}
      </div>
    );
  },
};
