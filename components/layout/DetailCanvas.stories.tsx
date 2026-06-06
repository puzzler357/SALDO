import React from 'react';
import { DetailCanvas } from './DetailCanvas';
import type { Meta, StoryObj } from '@storybook/react';

const meta: Meta<typeof DetailCanvas> = {
  title: 'Layout/DetailCanvas',
  component: DetailCanvas,
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj<typeof DetailCanvas>;

export const Default: Story = {
  render: () => (
    <DetailCanvas>
      <div className="p-8 text-center text-[var(--text-1)]">Детализация выбранного элемента</div>
    </DetailCanvas>
  ),
};

export const Empty: Story = {
  render: () => (
    <DetailCanvas>
      <div className="flex flex-col items-center justify-center h-full text-[var(--text-2)]">Выберите элемент</div>
    </DetailCanvas>
  ),
};

export const Loading: Story = {
  render: () => (
    <DetailCanvas>
      <div className="p-8 animate-pulse bg-[var(--bg-sunken)] rounded" style={{ height: 120 }} />
    </DetailCanvas>
  ),
};
