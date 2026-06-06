import type { Meta, StoryObj } from '@storybook/react';
import { Timeline } from './Timeline';
import { CheckCircle2, AlertCircle, Clock } from 'lucide-react';

const meta = {
  title: 'Data/Timeline',
  component: Timeline,
  tags: ['autodocs'],
} satisfies Meta<typeof Timeline>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    entries: [
      { id: '1', date: 'Today', title: 'Invoice #245 posted', description: 'Client: Altyn Asyr, amount: 12 450 €', accent: 'mint' },
      { id: '2', date: 'Yesterday', title: 'Payment received', description: 'Bank transfer from Turkmen Telecom', accent: 'mint' },
      { id: '3', date: '2 days ago', title: 'Expense recorded', description: 'Warehouse utilities — 2 300 €', accent: 'amber' },
      { id: '4', date: '4 days ago', title: 'Payroll approved', description: 'March cycle, 42 employees', accent: 'iris' },
      { id: '5', date: '1 week ago', title: 'Audit note added', description: 'Q1 review flagged 2 entries for revision', accent: 'coral' },
    ],
  },
};

export const Empty: Story = {
  args: {
    entries: [],
  },
};
