import type { Meta, StoryObj } from '@storybook/react';
import { Button } from './Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './DropdownMenu';

const meta = {
  title: 'Primitives/DropdownMenu',
  component: DropdownMenu,
  tags: ['autodocs'],
} satisfies Meta<typeof DropdownMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary">Open menu</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>Actions</DropdownMenuLabel>
        <DropdownMenuItem>Open in sheet</DropdownMenuItem>
        <DropdownMenuItem>Open in new tab</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-[var(--coral)]">Delete</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
};

export const StateMatrix: Story = {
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
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant={state.destructive ? 'destructive' : state.success ? 'primary' : 'secondary'}
                  size="sm"
                  loading={Boolean(state.loading)}
                  disabled={Boolean(state.disabled)}
                  className={state.label === 'Focus Ref' ? 'ring-2 ring-[var(--iris)] ring-offset-2 ring-offset-[var(--bg-canvas)]' : undefined}
                >
                  Open menu
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {state.empty ? (
                  <DropdownMenuLabel>No actions available</DropdownMenuLabel>
                ) : (
                  <>
                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                    <DropdownMenuItem>Open in sheet</DropdownMenuItem>
                    <DropdownMenuItem>Open in new tab</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-[var(--coral)]">Delete</DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ))}
      </div>
    );
  },
};
