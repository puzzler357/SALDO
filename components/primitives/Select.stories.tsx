import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { Field, Select, SelectOption } from './index';

const options: SelectOption[] = [
  { value: 'cash', label: 'Cash account' },
  { value: 'receivables', label: 'Receivables' },
  { value: 'payables', label: 'Payables' },
  { value: 'blocked', label: 'Blocked option', disabled: true },
];

const meta = {
  title: 'Primitives/Select',
  component: Select,
  tags: ['autodocs'],
} satisfies Meta<typeof Select>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  args: { value: 'cash', placeholder: 'Choose account', onValueChange: () => {}, options },
  render: () => {
    const [value, setValue] = useState('cash');
    return <Select value={value} onValueChange={setValue} options={options} placeholder="Choose account" />;
  },
};

export const StateMatrix: Story = {
  args: { value: 'cash', placeholder: 'Choose account', onValueChange: () => {}, options },
  render: () => {
    const [defaultValue, setDefaultValue] = useState('cash');
    const [activeValue, setActiveValue] = useState('receivables');
    const [successValue, setSuccessValue] = useState('payables');

    return (
      <div className="grid w-[560px] gap-4">
        <Field label="Default" hint="Idle select trigger">
          <Select value={defaultValue} onValueChange={setDefaultValue} options={options} placeholder="Choose account" />
        </Field>

        <Field label="Hover" hint="Visual hover reference">
          <Select value={defaultValue} onValueChange={setDefaultValue} options={options} triggerClassName="border-[var(--border-strong)]" />
        </Field>

        <Field label="Focus visible" hint="Outline and halo reference">
          <Select value={defaultValue} onValueChange={setDefaultValue} options={options} triggerClassName="outline outline-2 outline-[var(--iris)] ring-4 ring-[color:var(--iris-soft)]" />
        </Field>

        <Field label="Active" hint="Selected value is set">
          <Select value={activeValue} onValueChange={setActiveValue} options={options} />
        </Field>

        <Field label="Loading" hint="Backend options syncing">
          <Select value={activeValue} onValueChange={setActiveValue} options={options} disabled />
        </Field>

        <Field label="Disabled" hint="Input lock state">
          <Select value={defaultValue} onValueChange={setDefaultValue} options={options} disabled />
        </Field>

        <Field label="Error" error="Please pick a valid account type">
          <Select value={defaultValue} onValueChange={setDefaultValue} options={options} triggerClassName="border-[var(--coral)]" />
        </Field>

        <Field label="Success" hint="Selection validated">
          <Select value={successValue} onValueChange={setSuccessValue} options={options} triggerClassName="border-[var(--mint)] text-[var(--mint)]" />
        </Field>

        <Field label="Empty" hint="No option selected yet">
          <Select value="" onValueChange={setDefaultValue} options={options} placeholder="No selection" />
        </Field>
      </div>
    );
  },
};
