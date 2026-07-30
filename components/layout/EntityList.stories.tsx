import React from 'react';
import { EntityList } from './EntityList';
import type { Meta, StoryObj } from '@storybook/react';

interface EntityItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
}

const items: EntityItem[] = [
  { id: '1', sku: 'SKU-001', name: 'Товар 1', category: 'Категория A', quantity: 10, unit: 'шт' },
  { id: '2', sku: 'SKU-002', name: 'Товар 2', category: 'Категория B', quantity: 2, unit: 'шт' },
  { id: '3', sku: 'SKU-003', name: 'Товар 3', category: 'Категория A', quantity: 0, unit: 'шт' },
];

const meta: Meta<typeof EntityList<EntityItem>> = {
  title: 'Layout/EntityList',
  component: EntityList,
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    title: 'Товары',
    count: items.length,
    items,
    selectedId: '1',
    renderItem: (item) => (
      <div className="flex items-center gap-2 w-full">
        <span className="font-mono text-xs text-[var(--text-2)]">{item.sku}</span>
        <span className="font-medium text-[var(--text-1)]">{item.name}</span>
        <span className="text-xs text-[var(--text-3)]">{item.category}</span>
        <span className={`font-bold text-right ${item.quantity <= 5 ? 'text-[var(--coral)]' : ''}`}>{item.quantity} <span className="text-xs font-normal text-[var(--text-3)]">{item.unit}</span></span>
      </div>
    ),
  },
};

export const Empty: Story = {
  args: {
    title: 'Товары',
    count: 0,
    items: [],
    renderItem: () => null,
  },
};

export const Loading: Story = {
  args: {
    title: 'Товары',
    count: 0,
    items: [],
    renderItem: () => null,
  },
};
