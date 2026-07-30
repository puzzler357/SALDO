import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';

const meta = {
  title: 'Primitives/Dialog',
  component: Dialog,
  tags: ['autodocs'],
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  args: { open: false, title: 'Confirm action', description: 'This action cannot be undone.', onOpenChange: () => {}, children: null },
  render: () => {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Open confirm dialog</Button>
        <Dialog open={open} onOpenChange={setOpen} title="Confirm action" description="This action cannot be undone.">
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={() => setOpen(false)}>Delete</Button>
          </div>
        </Dialog>
      </>
    );
  },
};

export const StateMatrix: Story = {
  args: { open: false, title: 'Default', onOpenChange: () => {}, children: null },
  render: () => {
    const states = [
      'Default',
      'Hover Ref',
      'Focus Ref',
      'Active Ref',
      'Loading',
      'Disabled',
      'Error',
      'Success',
      'Empty',
    ];

    return (
      <div className="grid max-w-[960px] grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {states.map(label => (
          <div key={label} className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
            <p className="mb-2 text-xs text-[var(--text-2)]">{label}</p>
            <Button
              variant={label === 'Error' ? 'destructive' : label === 'Success' ? 'primary' : 'secondary'}
              loading={label === 'Loading'}
              disabled={label === 'Disabled'}
              className={label === 'Focus Ref' ? 'ring-2 ring-[var(--iris)] ring-offset-2 ring-offset-[var(--bg-canvas)]' : undefined}
            >
              Open dialog
            </Button>
            {label === 'Empty' ? <p className="mt-2 text-xs text-[var(--text-3)]">No content configured</p> : null}
          </div>
        ))}
      </div>
    );
  },
};
