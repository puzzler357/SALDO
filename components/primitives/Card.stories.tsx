import type { Meta, StoryObj } from '@storybook/react';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from './Card';
import { Badge } from './Badge';
import { Button } from './Button';

const meta = {
  title: 'Primitives/Card',
  component: Card,
  tags: ['autodocs'],
  args: {
    surface: 'surface-1',
  },
} satisfies Meta<typeof Card>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: args => (
    <Card {...args} className="w-[420px]">
      <CardHeader>
        <div>
          <CardTitle>Cash Position</CardTitle>
          <CardDescription>Last 30 days</CardDescription>
        </div>
        <Badge variant="info">Live</Badge>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-semibold tabular-nums">1 250 000 ₽</p>
      </CardContent>
      <CardFooter>
        <Button size="sm">Open details</Button>
      </CardFooter>
    </Card>
  ),
};

export const SurfaceMatrix: Story = {
  render: () => (
    <div className="grid w-[920px] grid-cols-3 gap-4">
      <Card surface="surface-0" className="border border-dashed border-[var(--border-hair)]">
        <CardHeader><CardTitle>surface-0</CardTitle></CardHeader>
        <CardContent><CardDescription>Canvas, transparent</CardDescription></CardContent>
      </Card>

      <Card surface="surface-1">
        <CardHeader><CardTitle>surface-1</CardTitle></CardHeader>
        <CardContent><CardDescription>Default card level</CardDescription></CardContent>
      </Card>

      <Card surface="surface-2">
        <CardHeader><CardTitle>surface-2</CardTitle></CardHeader>
        <CardContent><CardDescription>Glass floating level</CardDescription></CardContent>
      </Card>
    </div>
  ),
};

export const StateMatrix: Story = {
  render: () => {
    const states = [
      { label: 'Default', amount: '1 250 000 ₽' },
      { label: 'Hover Ref', amount: '1 261 400 ₽', interactive: true },
      { label: 'Focus Ref', amount: '1 261 400 ₽', className: 'ring-2 ring-[var(--iris)] ring-offset-2 ring-offset-[var(--bg-canvas)]' },
      { label: 'Active Ref', amount: '1 255 800 ₽', className: 'scale-[0.99]' },
      { label: 'Loading', amount: 'Loading...', className: 'animate-pulse' },
      { label: 'Disabled', amount: '1 240 000 ₽', className: 'opacity-40' },
      { label: 'Error', amount: 'Sync failed', badge: <Badge variant="error">Error</Badge> },
      { label: 'Success', amount: 'Posted', badge: <Badge variant="success">Success</Badge> },
      { label: 'Empty', amount: 'No data', badge: <Badge variant="outline">Empty</Badge> },
    ];

    return (
      <div className="grid w-[980px] grid-cols-3 gap-4">
        {states.map(state => (
          <Card key={state.label} surface="surface-1" interactive={Boolean(state.interactive)} className={state.className}>
            <CardHeader>
              <div>
                <CardTitle>{state.label}</CardTitle>
                <CardDescription>State reference</CardDescription>
              </div>
              {state.badge ?? <Badge variant="info">Card</Badge>}
            </CardHeader>
            <CardContent>
              <p className="text-lg font-semibold tabular-nums">{state.amount}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  },
};
