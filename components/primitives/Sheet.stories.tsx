import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { Button } from './Button';
import { Sheet } from './Sheet';

const meta = {
  title: 'Primitives/Sheet',
  component: Sheet,
  tags: ['autodocs'],
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  args: { open: false, title: 'Transaction details', size: 'md', onOpenChange: () => {}, children: null },
  render: () => {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Open side sheet</Button>
        <Sheet open={open} onOpenChange={setOpen} title="Transaction details" size="md">
          <div className="space-y-3">
            <p className="text-sm">This is a reusable side sheet primitive.</p>
            <Button onClick={() => setOpen(false)}>Close</Button>
          </div>
        </Sheet>
      </>
    );
  },
};

export const StateMatrix: Story = {
  args: { open: false, title: 'Default', size: 'md', onOpenChange: () => {}, children: null },
  render: () => {
    const states = [
      { label: 'Default' },
      { label: 'Hover Ref' },
      { label: 'Focus Ref' },
      { label: 'Active Ref' },
      { label: 'Loading', loading: true },
      { label: 'Disabled', disabled: true },
      { label: 'Error', destructive: true },
      { label: 'Success', success: true },
      { label: 'Empty', empty: true },
    ];

    return (
      <div className="grid max-w-[960px] grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {states.map(state => (
          <div key={state.label} className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
            <p className="mb-2 text-xs text-[var(--text-2)]">{state.label}</p>
            <Button
              variant={state.destructive ? 'destructive' : state.success ? 'primary' : 'secondary'}
              size="sm"
              loading={Boolean(state.loading)}
              disabled={Boolean(state.disabled)}
              className={state.label === 'Focus Ref' ? 'ring-2 ring-[var(--iris)] ring-offset-2 ring-offset-[var(--bg-canvas)]' : undefined}
            >
              Open sheet
            </Button>
            {state.empty ? <p className="mt-2 text-xs text-[var(--text-3)]">No body content</p> : null}
          </div>
        ))}
      </div>
    );
  },
};
