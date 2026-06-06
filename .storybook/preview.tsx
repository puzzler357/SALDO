import type { Preview } from '@storybook/react';
import '../theme/fonts.css';
import '../index.css';

const preview: Preview = {
  parameters: {
    layout: 'centered',
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    backgrounds: {
      default: 'canvas',
      values: [
        { name: 'canvas', value: '#F7F7F4' },
        { name: 'dark-canvas', value: '#0B0B0F' },
      ],
    },
    a11y: {
      test: 'todo',
    },
  },
  globalTypes: {
    theme: {
      name: 'Theme',
      defaultValue: 'light',
      toolbar: {
        icon: 'mirror',
        items: [
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' },
        ],
      },
    },
  },
  decorators: [
    (Story, context) => {
      const theme = context.globals.theme;
      const className = theme === 'dark'
        ? 'dark min-h-screen bg-[var(--bg-canvas)] p-6 text-[var(--text-1)]'
        : 'min-h-screen bg-[var(--bg-canvas)] p-6 text-[var(--text-1)]';

      return (
        <div className={className}>
          <Story />
        </div>
      );
    },
  ],
};

export default preview;