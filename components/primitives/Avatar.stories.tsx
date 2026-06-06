import type { Meta, StoryObj } from '@storybook/react';
import { Avatar } from './Avatar';

const meta = {
  title: 'Primitives/Avatar',
  component: Avatar,
  tags: ['autodocs'],
  args: {
    name: 'Alex Ivanov',
    size: 'md',
  },
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const Sizes: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <Avatar name="AI" size="xs" />
      <Avatar name="Alex Ivanov" size="sm" />
      <Avatar name="Alex Ivanov" size="md" />
      <Avatar name="Alex Ivanov" size="lg" />
      <Avatar name="Alex Ivanov" size="xl" />
    </div>
  ),
};

export const StateMatrix: Story = {
  render: () => {
    const states = [
      { label: 'XS Initials', props: { name: 'AI', size: 'xs' as const } },
      { label: 'SM Initials', props: { name: 'Alex Ivanov', size: 'sm' as const } },
      { label: 'MD Initials', props: { name: 'Alex Ivanov', size: 'md' as const } },
      { label: 'LG Initials', props: { name: 'Alex Ivanov', size: 'lg' as const } },
      { label: 'XL Initials', props: { name: 'Alex Ivanov', size: 'xl' as const } },
      {
        label: 'Image',
        props: {
          name: 'Alex Ivanov',
          size: 'md' as const,
          src: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=120&q=60',
        },
      },
      { label: 'Single Name', props: { name: 'Мария', size: 'md' as const } },
      { label: 'No Name', props: { size: 'md' as const } },
      {
        label: 'Custom Ring',
        props: { name: 'QA Team', size: 'md' as const, className: 'ring-2 ring-[var(--iris)]' },
      },
    ];

    return (
      <div className="grid max-w-[820px] grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {states.map(state => (
          <div key={state.label} className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
            <Avatar {...state.props} />
            <p className="text-xs text-[var(--text-2)]">{state.label}</p>
          </div>
        ))}
      </div>
    );
  },
};
