import type { Meta, StoryObj } from '@storybook/react';
import { Sparkles } from 'lucide-react';
import { Button } from './Button';

const meta = {
  title: 'Primitives/Button',
  component: Button,
  tags: ['autodocs'],
  args: {
    children: 'Save changes',
    variant: 'primary',
    size: 'md',
  },
  argTypes: {
    onClick: { action: 'clicked' },
  },
} satisfies Meta<typeof Button>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const StateMatrix: Story = {
  render: () => (
    <div className="grid gap-4">
      <div className="grid grid-cols-[140px_repeat(3,minmax(0,1fr))] items-center gap-3 text-sm">
        <span className="text-[var(--text-2)]">State</span>
        <span className="text-[var(--text-2)]">Primary</span>
        <span className="text-[var(--text-2)]">Secondary</span>
        <span className="text-[var(--text-2)]">AI</span>

        <span className="text-[var(--text-2)]">Default</span>
        <Button>Save changes</Button>
        <Button variant="secondary">Review draft</Button>
        <Button variant="ai" icon={<Sparkles className="h-4 w-4" />}>Generate</Button>

        <span className="text-[var(--text-2)]">Hover</span>
        <Button className="brightness-95">Save changes</Button>
        <Button variant="secondary" className="bg-[var(--bg-sunken)]">Review draft</Button>
        <Button variant="ai" className="brightness-95" icon={<Sparkles className="h-4 w-4" />}>Generate</Button>

        <span className="text-[var(--text-2)]">Focus visible</span>
        <Button className="outline outline-2 outline-[var(--iris)] ring-4 ring-[color:var(--iris-soft)]">Save changes</Button>
        <Button variant="secondary" className="outline outline-2 outline-[var(--iris)] ring-4 ring-[color:var(--iris-soft)]">Review draft</Button>
        <Button variant="ai" className="outline outline-2 outline-[var(--iris)] ring-4 ring-[color:var(--iris-soft)]" icon={<Sparkles className="h-4 w-4" />}>Generate</Button>

        <span className="text-[var(--text-2)]">Active</span>
        <Button className="scale-[0.98]">Save changes</Button>
        <Button variant="secondary" className="scale-[0.98]">Review draft</Button>
        <Button variant="ai" className="scale-[0.98]" icon={<Sparkles className="h-4 w-4" />}>Generate</Button>

        <span className="text-[var(--text-2)]">Loading</span>
        <Button loading>Save changes</Button>
        <Button variant="secondary" loading>Review draft</Button>
        <Button variant="ai" loading icon={<Sparkles className="h-4 w-4" />}>Generate</Button>

        <span className="text-[var(--text-2)]">Disabled</span>
        <Button disabled>Save changes</Button>
        <Button variant="secondary" disabled>Review draft</Button>
        <Button variant="ai" disabled icon={<Sparkles className="h-4 w-4" />}>Generate</Button>

        <span className="text-[var(--text-2)]">Error</span>
        <Button variant="destructive">Delete entry</Button>
        <Button variant="secondary" className="border-[var(--coral)] text-[var(--coral)]">Needs review</Button>
        <Button variant="ai" className="border border-[var(--coral)] bg-[var(--plum-soft)] text-[var(--coral)]" icon={<Sparkles className="h-4 w-4" />}>Retry prompt</Button>

        <span className="text-[var(--text-2)]">Success</span>
        <Button className="bg-[var(--mint)]">Posted</Button>
        <Button variant="secondary" className="border-[var(--mint)] text-[var(--mint)]">Approved</Button>
        <Button variant="ai" className="bg-[var(--plum)]" icon={<Sparkles className="h-4 w-4" />}>Suggested</Button>

        <span className="text-[var(--text-2)]">Empty</span>
        <Button fullWidth>No actions available</Button>
        <Button variant="ghost" fullWidth>Nothing selected</Button>
        <Button variant="ai" fullWidth icon={<Sparkles className="h-4 w-4" />}>No suggestions yet</Button>
      </div>
    </div>
  ),
};
