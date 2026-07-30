import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './Tabs';

const tabValues = ['overview', 'journal', 'attachments'] as const;

const meta = {
  title: 'Primitives/Tabs',
  component: Tabs,
  tags: ['autodocs'],
} satisfies Meta<typeof Tabs>;

export default meta;

type Story = StoryObj<typeof meta>;

function TabsExample({ value, onValueChange }: { value: string; onValueChange: (value: string) => void }) {
  return (
    <Tabs value={value} onValueChange={onValueChange} className="w-[680px]">
      <TabsList>
        {tabValues.map(tab => (
          <TabsTrigger key={tab} value={tab} isActive={value === tab}>
            {tab}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="overview">Overview content</TabsContent>
      <TabsContent value="journal">Journal content</TabsContent>
      <TabsContent value="attachments">Attachments content</TabsContent>
    </Tabs>
  );
}

export const Playground: Story = {
  args: { value: 'overview', onValueChange: () => {}, children: null },
  render: () => {
    const [value, setValue] = useState('overview');
    return <TabsExample value={value} onValueChange={setValue} />;
  },
};

export const StateMatrix: Story = {
  args: { value: 'overview', onValueChange: () => {}, children: null },
  render: () => {
    const [value, setValue] = useState('overview');
    return (
      <div className="grid w-[760px] gap-4">
        <div>
          <p className="mb-2 text-sm text-[var(--text-2)]">Default / Active / Empty</p>
          <TabsExample value={value} onValueChange={setValue} />
        </div>

        <div>
          <p className="mb-2 text-sm text-[var(--text-2)]">Hover / Focus visible / Disabled references</p>
          <div className="flex gap-2 border-b border-[var(--border-hair)] pb-1">
            <button className="rounded-t-lg px-4 py-3 text-sm text-[var(--text-2)] hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]" type="button">Hover</button>
            <button className="rounded-t-lg px-4 py-3 text-sm text-[var(--text-1)] ring-2 ring-[var(--iris)] ring-offset-2 ring-offset-[var(--bg-canvas)]" type="button">Focus</button>
            <button className="rounded-t-lg px-4 py-3 text-sm opacity-40" type="button" disabled>Disabled</button>
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm text-[var(--text-2)]">Error / Success / Loading references</p>
          <div className="flex gap-2 border-b border-[var(--border-hair)] pb-1">
            <button className="rounded-t-lg border-b-2 border-[var(--coral)] px-4 py-3 text-sm text-[var(--coral)]" type="button">Error</button>
            <button className="rounded-t-lg border-b-2 border-[var(--mint)] px-4 py-3 text-sm text-[var(--mint)]" type="button">Success</button>
            <button className="rounded-t-lg px-4 py-3 text-sm text-[var(--text-2)]" type="button">Loading...</button>
          </div>
        </div>
      </div>
    );
  },
};
