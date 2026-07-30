import type { Meta, StoryObj } from '@storybook/react';
import { Field } from './Field';
import { Input } from './Input';

const meta = {
  title: 'Primitives/Field',
  component: Field,
  tags: ['autodocs'],
} satisfies Meta<typeof Field>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  args: { label: 'Account name', hint: 'Used in reports and exports', children: null },
  render: () => (
    <Field label="Account name" hint="Used in reports and exports">
      <Input placeholder="Enter account name" />
    </Field>
  ),
};

export const ErrorState: Story = {
  args: { label: 'Account name', error: 'Account name is required', children: null },
  render: () => (
    <Field label="Account name" error="Account name is required">
      <Input aria-invalid="true" />
    </Field>
  ),
};

interface FieldStateCase {
  label: string;
  props: {
    label: string;
    hint?: string;
    error?: string;
    placeholder?: string;
    value?: string;
    disabled?: boolean;
  };
  inputClass?: string;
}

export const StateMatrix: Story = {
  args: { label: 'Account', children: null },
  render: () => {
    const states: FieldStateCase[] = [
      { label: 'Default', props: { label: 'Account', hint: 'Used in reports', placeholder: 'Enter account' } },
      { label: 'Hover Ref', props: { label: 'Account', hint: 'Hover reference', placeholder: 'Hovered field' } },
      { label: 'Focus Ref', props: { label: 'Account', hint: 'Focused field', placeholder: 'Focused field' }, inputClass: 'ring-2 ring-[var(--iris)] ring-offset-2 ring-offset-[var(--bg-canvas)]' },
      { label: 'Active Ref', props: { label: 'Account', hint: 'Active edit', value: 'Cash account' } },
      { label: 'Loading', props: { label: 'Account', hint: 'Loading...' }, inputClass: 'animate-pulse' },
      { label: 'Disabled', props: { label: 'Account', hint: 'Read from lock', value: 'Locked', disabled: true } },
      { label: 'Error', props: { label: 'Account', error: 'Account name is required', placeholder: 'Required' } },
      { label: 'Success', props: { label: 'Account', hint: 'Validated successfully', value: 'Revenue account' } },
      { label: 'Empty', props: { label: 'Account', hint: 'No value yet', placeholder: 'Empty state' } },
    ];

    return (
      <div className="grid max-w-[980px] grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {states.map(state => (
          <div key={state.label} className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
            <p className="mb-2 text-xs text-[var(--text-2)]">{state.label}</p>
            <Field label={state.props.label} hint={state.props.hint} error={state.props.error}>
              <Input
                placeholder={state.props.placeholder}
                value={state.props.value}
                disabled={state.props.disabled}
                aria-invalid={state.props.error ? 'true' : undefined}
                className={state.inputClass}
                onChange={() => undefined}
              />
            </Field>
          </div>
        ))}
      </div>
    );
  },
};
