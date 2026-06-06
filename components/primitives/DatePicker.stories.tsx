import type { Meta, StoryObj } from '@storybook/react';
import { DatePicker } from './DatePicker';

const meta = {
  title: 'Primitives/DatePicker',
  component: DatePicker,
  tags: ['autodocs'],
  args: {
    label: 'Document date',
  },
} satisfies Meta<typeof DatePicker>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const StateMatrix: Story = {
  render: () => (
    <div className="grid w-[520px] gap-4">
      <DatePicker label="Default" />
      <DatePicker label="Hover" className="border-[var(--border-strong)]" />
      <DatePicker label="Focus" className="ring-4 ring-[color:var(--iris-soft)] outline outline-2 outline-[var(--iris)]" />
      <DatePicker label="Active" defaultValue="2026-05-25" />
      <DatePicker label="Loading" defaultValue="2026-05-25" disabled className="opacity-80" />
      <DatePicker label="Disabled" disabled />
      <DatePicker label="Error" error="Invalid period end date" />
      <DatePicker label="Success" defaultValue="2026-05-25" className="border-[var(--mint)] text-[var(--mint)]" />
      <DatePicker label="Empty" hint="No date selected" />
    </div>
  ),
};
