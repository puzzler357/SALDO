import type { Meta, StoryObj } from '@storybook/react';
import { Checkbox, CheckboxField } from './Checkbox';

const meta = {
  title: 'Primitives/Checkbox',
  component: Checkbox,
  tags: ['autodocs'],
  args: {
    checked: false,
  },
  argTypes: {
    onCheckedChange: { action: 'checked-change' },
  },
} satisfies Meta<typeof Checkbox>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const StateMatrix: Story = {
  render: () => (
    <div className="grid w-[520px] gap-4">
      <CheckboxField label="Default" description="Unchecked idle state" />
      <CheckboxField label="Hover" description="Visual reference for hover" className="rounded-[var(--radius-md)] border border-[var(--border-hair)] p-2" />
      <CheckboxField label="Focus visible" description="Outline and halo should appear" className="rounded-[var(--radius-md)] p-2 ring-4 ring-[color:var(--iris-soft)] outline outline-2 outline-[var(--iris)]" />
      <CheckboxField label="Active" description="Pressed state reference" checked />
      <CheckboxField label="Loading" description="Server mutation in flight" checked disabled />
      <CheckboxField label="Disabled" description="User cannot change this option" disabled />
      <CheckboxField label="Error" description="Selection is required" className="rounded-[var(--radius-md)] border border-[var(--coral)] p-2" />
      <CheckboxField label="Success" description="Requirement satisfied" checked className="rounded-[var(--radius-md)] border border-[var(--mint)] p-2" />
      <CheckboxField label="Empty" description="No value selected yet" />
    </div>
  ),
};
