import type { Meta, StoryObj } from '@storybook/react';
import { NavRail } from './NavRail';

const meta: Meta<typeof NavRail> = {
  title: 'Layout/NavRail',
  component: NavRail,
};
export default meta;

type Story = StoryObj<typeof NavRail>;

export const Default: Story = {
  args: {
    // Add minimal required props if any
  },
};
