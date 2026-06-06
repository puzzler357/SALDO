import type { Meta, StoryObj } from '@storybook/react';
import { CoPilotRail } from './CoPilotRail';

const meta: Meta<typeof CoPilotRail> = {
  title: 'Layout/CoPilotRail',
  component: CoPilotRail,
  parameters: {
    layout: 'fullscreen',
  },
};
export default meta;

type Story = StoryObj<typeof CoPilotRail>;

export const Default: Story = {
  args: {
    onClose: () => {},
  },
  render: args => (
    <div className="flex h-[600px] bg-[var(--bg-canvas)]">
      <div className="flex-1" />
      <CoPilotRail {...args} />
    </div>
  ),
};

export const WithContent: Story = {
  args: {
    onClose: () => {},
  },
  render: args => (
    <div className="flex h-[600px] bg-[var(--bg-canvas)]">
      <div className="flex-1 border border-dashed border-[var(--border-strong)] m-4 rounded-[var(--radius-lg)]" />
      <CoPilotRail {...args} />
    </div>
  ),
};
