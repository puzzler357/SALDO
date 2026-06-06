import type { Meta, StoryObj } from '@storybook/react';
import { Button } from './Button';
import { Tooltip } from './Tooltip';

const meta = {
  title: 'Primitives/Tooltip',
  component: Tooltip,
  tags: ['autodocs'],
} satisfies Meta<typeof Tooltip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  args: {
    content: 'Open command palette (Ctrl+K)',
    children: <Button variant="secondary">Hover me</Button>,
  },
  render: args => <Tooltip {...args} />,
};

export const StateMatrix: Story = {
  args: {
    content: 'Tooltip content',
    children: <Button variant="secondary">Trigger</Button>,
  },
  render: () => {
    const states = [
      { label: 'Top / Start', side: 'top' as const, align: 'start' as const },
      { label: 'Top / Center', side: 'top' as const, align: 'center' as const },
      { label: 'Top / End', side: 'top' as const, align: 'end' as const },
      { label: 'Right / Start', side: 'right' as const, align: 'start' as const },
      { label: 'Right / Center', side: 'right' as const, align: 'center' as const },
      { label: 'Right / End', side: 'right' as const, align: 'end' as const },
      { label: 'Bottom / Start', side: 'bottom' as const, align: 'start' as const },
      { label: 'Bottom / Center', side: 'bottom' as const, align: 'center' as const },
      { label: 'Disabled', side: 'bottom' as const, align: 'end' as const, disabled: true },
    ];

    return (
      <div className="grid max-w-[820px] grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {states.map(state => (
          <div key={state.label} className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
            <p className="mb-2 text-xs text-[var(--text-2)]">{state.label}</p>
            <Tooltip
              content={`State: ${state.label}`}
              side={state.side}
              align={state.align}
              disabled={Boolean(state.disabled)}
            >
              <Button variant="secondary" size="sm">
                Hover
              </Button>
            </Tooltip>
          </div>
        ))}
      </div>
    );
  },
};
