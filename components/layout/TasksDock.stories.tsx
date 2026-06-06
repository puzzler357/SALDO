import type { Meta, StoryObj } from '@storybook/react';
import { TasksDock } from './TasksDock';

const meta: Meta<typeof TasksDock> = {
  title: 'Layout/TasksDock',
  component: TasksDock,
};
export default meta;

type Story = StoryObj<typeof TasksDock>;

export const Default: Story = {
  args: {
    // Add minimal required props if any
  },
};
