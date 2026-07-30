import type { Meta, StoryObj } from '@storybook/react';
import { Button } from './Button';
import { Popover } from './Popover';

const meta = {
  title: 'Primitives/Popover',
  component: Popover,
  tags: ['autodocs'],
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  args: { trigger: <Button variant="secondary">Open popover</Button>, children: null },
  render: () => (
    <Popover trigger={<Button variant="secondary">Open popover</Button>}>
      <div className="space-y-2">
        <p className="text-sm">Quick filter</p>
        <p className="text-xs text-[var(--text-2)]">Use this panel for compact inline controls.</p>
      </div>
    </Popover>
  ),
};

export const StateMatrix: Story = {
  args: { trigger: <Button variant="secondary">Open popover</Button>, children: null },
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
            <Popover
              trigger={
                <Button
                  variant={state.destructive ? 'destructive' : state.success ? 'primary' : 'secondary'}
                  size="sm"
                  loading={Boolean(state.loading)}
                  disabled={Boolean(state.disabled)}
                  className={state.label === 'Focus Ref' ? 'ring-2 ring-[var(--iris)] ring-offset-2 ring-offset-[var(--bg-canvas)]' : undefined}
                >
                  Open
                </Button>
              }
            >
              {state.empty ? (
                <p className="text-xs text-[var(--text-3)]">No options available.</p>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm">Popover content</p>
                  <p className="text-xs text-[var(--text-2)]">State: {state.label}</p>
                </div>
              )}
            </Popover>
          </div>
        ))}
      </div>
    );
  },
};
