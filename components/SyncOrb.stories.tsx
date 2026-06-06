import type { Meta, StoryObj } from '@storybook/react';
import { SyncOrb } from '../SyncOrb';

const meta = {
  title: 'Components/SyncOrb',
  component: SyncOrb,
  tags: ['autodocs'],
} satisfies Meta<typeof SyncOrb>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => <SyncOrb />,
};

export const StateMatrix: Story = {
  render: () => (
    <div className="grid w-[400px] gap-4">
      <div className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
        <p className="mb-2 text-xs text-[var(--text-2)]">Online (default)</p>
        <SyncOrb />
      </div>
      <div className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
        <p className="mb-2 text-xs text-[var(--text-2)]">Offline — orb shows amber</p>
        <SyncOrb />
      </div>
      <div className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
        <p className="mb-2 text-xs text-[var(--text-2)]">Syncing — orb shows iris, fast pulse</p>
        <SyncOrb />
      </div>
      <div className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
        <p className="mb-2 text-xs text-[var(--text-2)]">Error — orb shows coral, retry button in popover</p>
        <SyncOrb />
      </div>
    </div>
  ),
};