import type { Meta, StoryObj } from '@storybook/react';
import { Badge } from './Badge';

const meta = {
  title: 'Primitives/Badge',
  component: Badge,
  tags: ['autodocs'],
  args: {
    children: 'Status',
  },
} satisfies Meta<typeof Badge>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const VariantMatrix: Story = {
  render: () => (
    <div className="grid w-[760px] grid-cols-4 gap-3">
      <Badge variant="default">Default</Badge>
      <Badge variant="success">Success</Badge>
      <Badge variant="warning">Warning</Badge>
      <Badge variant="error">Error</Badge>
      <Badge variant="info">Info</Badge>
      <Badge variant="ai">AI</Badge>
      <Badge variant="outline">Outline</Badge>
      <Badge variant="default" className="opacity-40">Disabled ref</Badge>
    </div>
  ),
};

export const StateMatrix: Story = {
  render: () => {
    const states = [
      { label: 'Default', variant: 'default' as const, text: 'Ready' },
      { label: 'Hover Ref', variant: 'info' as const, text: 'Hover' },
      { label: 'Focus Ref', variant: 'outline' as const, text: 'Focus' },
      { label: 'Active Ref', variant: 'warning' as const, text: 'Active' },
      { label: 'Loading', variant: 'info' as const, text: 'Loading...' },
      { label: 'Disabled', variant: 'default' as const, text: 'Disabled', className: 'opacity-40' },
      { label: 'Error', variant: 'error' as const, text: 'Failed' },
      { label: 'Success', variant: 'success' as const, text: 'Done' },
      { label: 'Empty', variant: 'outline' as const, text: 'Empty' },
    ];

    return (
      <div className="grid w-[760px] grid-cols-3 gap-3">
        {states.map(state => (
          <div key={state.label} className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
            <p className="mb-2 text-xs text-[var(--text-2)]">{state.label}</p>
            <Badge variant={state.variant} className={state.className}>{state.text}</Badge>
          </div>
        ))}
      </div>
    );
  },
};
