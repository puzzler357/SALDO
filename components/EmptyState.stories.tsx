import type { Meta, StoryObj } from '@storybook/react';
import { Plus, Search } from 'lucide-react';
import { EmptyState } from './EmptyState';

const meta = {
  title: 'Components/EmptyState',
  component: EmptyState,
  tags: ['autodocs'],
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    title: 'No invoices yet',
    subtitle: 'Create your first invoice to get started with billing.',
    actions: [
      { label: 'Create invoice', variant: 'primary', onClick: () => {} },
      { label: 'Import', variant: 'secondary', onClick: () => {} },
    ],
    skeletonPreview: true,
    skeletonRows: 2,
  },
};

export const WithIcon: Story = {
  args: {
    title: 'Nothing found',
    subtitle: 'Try adjusting your search or filters.',
    icon: <Search className="h-5 w-5" />,
    skeletonPreview: false,
  },
};

export const SingleAction: Story = {
  args: {
    title: 'No contacts',
    subtitle: 'Add a contact to start tracking relationships.',
    actions: [{ label: 'Add contact', variant: 'primary', onClick: () => {} }],
    skeletonRows: 1,
  },
};

export const EmptyNoActions: Story = {
  args: {
    title: 'No data available',
    subtitle: 'This section will populate automatically once transactions are recorded.',
    actions: [],
    skeletonPreview: true,
    skeletonRows: 3,
  },
};

export const StateMatrix: Story = {
  args: { title: 'Default', subtitle: 'Standard empty state with preview and actions.' },
  render: () => (
    <div className="grid max-w-[980px] grid-cols-1 gap-4 sm:grid-cols-2">
      <EmptyState
        title="Default"
        subtitle="Standard empty state with preview and actions."
        actions={[
          { label: 'Primary', variant: 'primary', onClick: () => {} },
          { label: 'Secondary', variant: 'secondary', onClick: () => {} },
        ]}
        skeletonRows={2}
      />
      <EmptyState
        title="Hover / Focus"
        subtitle="Interactive states are inherited from Button."
        actions={[
          { label: 'Hover me', variant: 'primary', onClick: () => {} },
        ]}
        skeletonPreview={false}
      />
      <EmptyState
        title="Error"
        subtitle="Something went wrong while loading data."
        actions={[
          { label: 'Retry', variant: 'primary', onClick: () => {} },
          { label: 'Dismiss', variant: 'ghost', onClick: () => {} },
        ]}
        skeletonPreview={false}
      />
      <EmptyState
        title="Success"
        subtitle="All tasks completed. Nothing more to show."
        actions={[{ label: 'Archive', variant: 'secondary', onClick: () => {} }]}
        skeletonRows={1}
      />
      <EmptyState
        title="Loading"
        subtitle="Fetching fresh data from the server..."
        actions={[{ label: 'Cancel', variant: 'ghost', onClick: () => {} }]}
        skeletonRows={3}
      />
      <EmptyState
        title="Disabled"
        subtitle="This feature is not available in your plan."
        actions={[{ label: 'Upgrade', variant: 'primary', onClick: () => {}, icon: <Plus className="h-4 w-4" /> }]}
        skeletonPreview={false}
      />
    </div>
  ),
};
