import type { Meta, StoryObj } from '@storybook/react';
import { KbdHint } from './KbdHint';

const meta = {
  title: 'Primitives/KbdHint',
  component: KbdHint,
  tags: ['autodocs'],
  args: {
    keys: ['Ctrl', 'K'],
  },
} satisfies Meta<typeof KbdHint>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const StateMatrix: Story = {
  render: () => {
    const states = [
      { label: 'Search', keys: ['Ctrl', 'K'] },
      { label: 'Save', keys: ['Ctrl', 'S'] },
      { label: 'Undo', keys: ['Ctrl', 'Z'] },
      { label: 'Redo', keys: ['Ctrl', 'Shift', 'Z'] },
      { label: 'Duplicate', keys: ['Ctrl', 'D'] },
      { label: 'Jump', keys: ['Ctrl', 'J'] },
      { label: 'Navigate', keys: ['Alt', 'N'] },
      { label: 'Submit', keys: ['Enter'] },
      { label: 'Cancel', keys: ['Esc'] },
    ];

    return (
      <div className="grid max-w-[900px] grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {states.map(state => (
          <div key={state.label} className="flex items-center justify-between rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
            <p className="text-xs text-[var(--text-2)]">{state.label}</p>
            <KbdHint keys={state.keys} />
          </div>
        ))}
      </div>
    );
  },
};
