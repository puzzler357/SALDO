import type { Meta, StoryObj } from '@storybook/react';
import { Filter } from 'lucide-react';
import { Chip } from './Chip';

const meta = {
  title: 'Primitives/Chip',
  component: Chip,
  tags: ['autodocs'],
  args: {
    children: 'Filter chip',
  },
  argTypes: {
    onClick: { action: 'clicked' },
  },
} satisfies Meta<typeof Chip>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const StateMatrix: Story = {
  render: () => (
    <div className="grid w-[760px] grid-cols-3 gap-3">
      <Chip>Default</Chip>
      <Chip className="bg-[var(--bg-sunken)]">Hover ref</Chip>
      <Chip className="ring-4 ring-[color:var(--iris-soft)] outline outline-2 outline-[var(--iris)]">Focus ref</Chip>
      <Chip selected>Active</Chip>
      <Chip selected disabled>Loading ref</Chip>
      <Chip disabled>Disabled</Chip>
      <Chip selected tone="error">Error</Chip>
      <Chip selected tone="success">Success</Chip>
      <Chip icon={<Filter className="h-3.5 w-3.5" />}>Empty</Chip>
    </div>
  ),
};
