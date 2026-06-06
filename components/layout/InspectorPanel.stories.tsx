import React from 'react';
import { InspectorPanel } from './InspectorPanel';
import type { Meta, StoryObj } from '@storybook/react';

const meta: Meta<typeof InspectorPanel> = {
  title: 'Layout/InspectorPanel',
  component: InspectorPanel,
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj<typeof InspectorPanel>;

export const Default: Story = {
  render: () => (
    <InspectorPanel>
      <div className="p-6 text-[var(--text-1)]">Инспектор: метаданные, вложения, история изменений</div>
    </InspectorPanel>
  ),
};

export const Empty: Story = {
  render: () => (
    <InspectorPanel>
      <div className="flex flex-col items-center justify-center h-full text-[var(--text-2)]">Нет данных для отображения</div>
    </InspectorPanel>
  ),
};

export const Loading: Story = {
  render: () => (
    <InspectorPanel>
      <div className="p-8 animate-pulse bg-[var(--bg-sunken)] rounded" style={{ height: 80 }} />
    </InspectorPanel>
  ),
};
