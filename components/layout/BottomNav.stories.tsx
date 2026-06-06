import type { Meta, StoryObj } from '@storybook/react';
import { BottomNav } from './BottomNav';

const meta: Meta<typeof BottomNav> = {
  title: 'Layout/BottomNav',
  component: BottomNav,
  parameters: {
    layout: 'fullscreen',
  },
};
export default meta;

type Story = StoryObj<typeof BottomNav>;

export const Default: Story = {
  render: () => (
    <div className="relative h-[200px] w-[375px] border border-[var(--border-hair)] bg-[var(--bg-canvas)]">
      <BottomNav />
    </div>
  ),
};
