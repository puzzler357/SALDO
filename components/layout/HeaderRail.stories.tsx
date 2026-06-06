import type { Meta, StoryObj } from '@storybook/react';
import { HeaderRail } from './HeaderRail';

const meta: Meta<typeof HeaderRail> = {
  title: 'Layout/HeaderRail',
  component: HeaderRail,
};
export default meta;

type Story = StoryObj<typeof HeaderRail>;

export const Default: Story = {
  args: {
    // Add minimal required props if any
  },
};
