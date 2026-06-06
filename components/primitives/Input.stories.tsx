import type { Meta, StoryObj } from '@storybook/react';
import { Field, Input } from './index';

const meta = {
  title: 'Primitives/Input',
  component: Input,
  tags: ['autodocs'],
  args: {
    placeholder: 'Enter value',
    variant: 'underline',
  },
} satisfies Meta<typeof Input>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const StateMatrix: Story = {
  render: () => (
    <div className="grid w-[520px] gap-4">
      <Field label="Default" hint="Regular editable field">
        <Input placeholder="Enter value" />
      </Field>

      <Field label="Hover" hint="Visual reference for hover state">
        <Input placeholder="Enter value" className="border-[var(--border-strong)]" />
      </Field>

      <Field label="Focus visible" hint="Outline + halo should be visible">
        <Input placeholder="Focused field" className="outline outline-2 outline-[var(--iris)] ring-4 ring-[color:var(--iris-soft)]" />
      </Field>

      <Field label="Active" hint="In-flight editing state">
        <Input defaultValue="125000" />
      </Field>

      <Field label="Loading" hint="Background data is loading">
        <Input placeholder="Loading..." disabled className="opacity-80" />
      </Field>

      <Field label="Disabled" hint="Field cannot be edited right now">
        <Input placeholder="Disabled field" disabled />
      </Field>

      <Field label="Error" error="Amount must be greater than zero">
        <Input aria-invalid="true" defaultValue="0" />
      </Field>

      <Field label="Success" hint="Value validated successfully">
        <Input defaultValue="125000" className="border-[var(--mint)] text-[var(--mint)]" />
      </Field>

      <Field label="Empty" hint="No preset value yet">
        <Input placeholder="No data yet" />
      </Field>
    </div>
  ),
};
