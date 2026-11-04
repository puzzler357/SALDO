import type { Meta, StoryObj } from '@storybook/react';
import { AppShell } from './AppShell';
import { NavRail } from './NavRail';
import { HeaderRail } from './HeaderRail';
import { TasksDock } from './TasksDock';

const meta: Meta<typeof AppShell> = {
  title: 'Layout/AppShell',
  component: AppShell,
  parameters: {
    layout: 'fullscreen',
  },
};
export default meta;

type Story = StoryObj<typeof AppShell>;

export const Default: Story = {
  args: {
    navRail: (
      <NavRail isOpen setIsOpen={() => {}} currentPage="/" onNavigate={() => {}} onOpenHelp={() => {}} />
    ),
    headerRail: <HeaderRail currentPath="/" onOpenNav={() => {}} />,
    tasksDock: <TasksDock />,
    children: <div style={{ padding: 32 }}>Main content area</div>,
  },
};
