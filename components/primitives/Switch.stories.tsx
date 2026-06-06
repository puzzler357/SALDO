import type { Meta, StoryObj } from '@storybook/react';
import { Switch, SwitchField } from './Switch';

const meta = {
  title: 'Primitives/Switch',
  component: Switch,
  tags: ['autodocs'],
  args: {
    checked: false,
  },
  argTypes: {
    onCheckedChange: { action: 'checked-change' },
  },
} satisfies Meta<typeof Switch>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const StateMatrix: Story = {
  render: () => (
    <div className="grid w-[560px] gap-4">
      <SwitchField label="Default" description="Unchecked idle state" />
      <SwitchField label="Hover" description="Visual reference for hover" className="rounded-[var(--radius-md)] border border-[var(--border-hair)] p-2" />
      <SwitchField label="Focus visible" description="Outline + halo reference" className="rounded-[var(--radius-md)] p-2 ring-4 ring-[color:var(--iris-soft)] outline outline-2 outline-[var(--iris)]" />
      <SwitchField label="Active" description="Checked state" checked />
      <SwitchField label="Loading" description="Server update in flight" checked disabled />
      <SwitchField label="Disabled" description="Cannot be toggled" disabled />
      <SwitchField label="Error" description="Required policy is off" className="rounded-[var(--radius-md)] border border-[var(--coral)] p-2" />
      <SwitchField label="Success" description="Policy enabled" checked className="rounded-[var(--radius-md)] border border-[var(--mint)] p-2" />
      <SwitchField label="Empty" description="No prior preference" />
    </div>
  ),
};
