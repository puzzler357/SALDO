import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { Combobox, ComboboxOption } from './Combobox';

const options: ComboboxOption[] = [
  { value: 'cash', label: 'Cash account' },
  { value: 'bank', label: 'Bank account' },
  { value: 'ar', label: 'Receivables' },
  { value: 'ap', label: 'Payables' },
  { value: 'blocked', label: 'Blocked option', disabled: true },
];

const meta = {
  title: 'Primitives/Combobox',
  component: Combobox,
  tags: ['autodocs'],
} satisfies Meta<typeof Combobox>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  args: { placeholder: 'Choose account', onValueChange: () => {}, options },
  render: () => {
    const [value, setValue] = useState<string | undefined>('cash');
    return <Combobox value={value} onValueChange={setValue} options={options} placeholder="Choose account" />;
  },
};

export const StateMatrix: Story = {
  args: { placeholder: 'Default', onValueChange: () => {}, options },
  render: () => {
    const [value, setValue] = useState<string | undefined>('bank');
    return (
      <div className="grid w-[560px] gap-4">
        <Combobox value={value} onValueChange={setValue} options={options} placeholder="Default" />
        <Combobox value={value} onValueChange={setValue} options={options} className="brightness-95" placeholder="Hover ref" />
        <Combobox value={value} onValueChange={setValue} options={options} className="ring-4 ring-[color:var(--iris-soft)] outline outline-2 outline-[var(--iris)]" placeholder="Focus ref" />
        <Combobox value={value} onValueChange={setValue} options={options} placeholder="Active" />
        <Combobox value={value} onValueChange={setValue} options={options} disabled placeholder="Loading ref" />
        <Combobox value={value} onValueChange={setValue} options={options} disabled placeholder="Disabled" />
        <Combobox value={value} onValueChange={setValue} options={options} className="border-[var(--coral)]" placeholder="Error ref" />
        <Combobox value={value} onValueChange={setValue} options={options} className="border-[var(--mint)] text-[var(--mint)]" placeholder="Success ref" />
        <Combobox value={undefined} onValueChange={setValue} options={options} placeholder="Empty" />
      </div>
    );
  },
};
