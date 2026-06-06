import type { Meta, StoryObj } from '@storybook/react';
import { TaskCueChip } from './TaskCueChip';

const meta: Meta<typeof TaskCueChip> = {
  title: 'Layout/TaskCueChip',
  component: TaskCueChip,
};
export default meta;

type Story = StoryObj<typeof TaskCueChip>;

export const Default: Story = {
  args: {
    // Add minimal required props if any
  },
};
