import type { Meta, StoryObj } from '@storybook/react';
import { Cockpit } from './Cockpit';

const meta: Meta<typeof Cockpit> = {
  title: 'Dashboard/Cockpit',
  component: Cockpit,
  parameters: {
    layout: 'fullscreen',
  },
};
export default meta;

type Story = StoryObj<typeof Cockpit>;

export const Default: Story = {
  args: {},
};
