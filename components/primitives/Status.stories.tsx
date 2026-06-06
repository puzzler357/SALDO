import type { Meta, StoryObj } from '@storybook/react';
import { Status } from './Status';

const meta = {
  title: 'Primitives/Status',
  component: Status,
  tags: ['autodocs'],
  args: {
    children: 'Pending review',
  },
} satisfies Meta<typeof Status>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const ToneMatrix: Story = {
  render: () => (
    <div className="grid w-[520px] gap-2">
      <Status tone="neutral">Neutral</Status>
      <Status tone="info">Info</Status>
      <Status tone="success">Success</Status>
      <Status tone="warning">Warning</Status>
      <Status tone="error">Error</Status>
      <Status tone="ai">AI</Status>
      <Status tone="neutral" withDot={false}>Without dot</Status>
    </div>
  ),
};

export const StateMatrix: Story = {
  render: () => {
    const states = [
      { label: 'Default', tone: 'neutral' as const, text: 'Ready', withDot: true },
      { label: 'Hover Ref', tone: 'info' as const, text: 'Hovered', withDot: true },
      { label: 'Focus Ref', tone: 'info' as const, text: 'Focused', withDot: true, className: 'ring-2 ring-[var(--iris)] rounded-md px-1' },
      { label: 'Active Ref', tone: 'warning' as const, text: 'Active', withDot: true },
      { label: 'Loading', tone: 'info' as const, text: 'Loading...', withDot: true, className: 'animate-pulse' },
      { label: 'Disabled', tone: 'neutral' as const, text: 'Disabled', withDot: true, className: 'opacity-40' },
      { label: 'Error', tone: 'error' as const, text: 'Failed', withDot: true },
      { label: 'Success', tone: 'success' as const, text: 'Saved', withDot: true },
      { label: 'Empty', tone: 'neutral' as const, text: 'No status', withDot: false },
    ];

    return (
      <div className="grid w-[760px] grid-cols-3 gap-3">
        {states.map(state => (
          <div key={state.label} className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
            <p className="mb-2 text-xs text-[var(--text-2)]">{state.label}</p>
            <Status tone={state.tone} withDot={state.withDot} className={state.className}>
              {state.text}
            </Status>
          </div>
        ))}
      </div>
    );
  },
};
