import type { Meta, StoryObj } from '@storybook/react';
import { Skeleton } from './Skeleton';

const meta = {
  title: 'Primitives/Skeleton',
  component: Skeleton,
  tags: ['autodocs'],
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: () => (
    <div className="w-[420px] space-y-2">
      <Skeleton className="h-5 w-1/3" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-24 w-full" />
    </div>
  ),
};

export const StateMatrix: Story = {
  render: () => {
    const states = [
      { label: 'Title', className: 'h-5 w-1/3' },
      { label: 'Subtitle', className: 'h-4 w-2/3' },
      { label: 'Paragraph', className: 'h-4 w-full' },
      { label: 'Button', className: 'h-10 w-32 rounded-xl' },
      { label: 'Input', className: 'h-10 w-full rounded-lg' },
      { label: 'Card', className: 'h-24 w-full rounded-2xl' },
      { label: 'Table Cell', className: 'h-8 w-full rounded-md' },
      { label: 'Avatar', className: 'h-10 w-10 rounded-full' },
      { label: 'Chip', className: 'h-7 w-20 rounded-full' },
    ];

    return (
      <div className="grid max-w-[980px] grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {states.map(state => (
          <div key={state.label} className="rounded-[var(--radius-lg)] border border-[var(--border-hair)] p-3">
            <p className="mb-2 text-xs text-[var(--text-2)]">{state.label}</p>
            <Skeleton className={state.className} />
          </div>
        ))}
      </div>
    );
  },
};
