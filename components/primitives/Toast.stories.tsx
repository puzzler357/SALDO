import type { Meta, StoryObj } from '@storybook/react';
import {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from './Toast';

const meta = {
  title: 'Primitives/Toast',
  component: Toast,
  tags: ['autodocs'],
  args: {
    open: true,
    tone: 'info',
    progress: 0.6,
  },
} satisfies Meta<typeof Toast>;

export default meta;

type Story = StoryObj<typeof meta>;

function ToastShowcase() {
  return (
    <ToastProvider>
      <div className="flex w-[460px] flex-col gap-3">
        <Toast open tone="info" progress={0.8}>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <ToastTitle>Sync scheduled</ToastTitle>
              <ToastDescription>Changes are queued and will be pushed on reconnect.</ToastDescription>
            </div>
            <ToastAction altText="Undo queue">Undo</ToastAction>
            <ToastClose />
          </div>
        </Toast>

        <Toast open tone="success" progress={0.45}>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <ToastTitle>Payment posted</ToastTitle>
              <ToastDescription>Invoice INV-1042 has been reconciled successfully.</ToastDescription>
            </div>
            <ToastClose />
          </div>
        </Toast>

        <Toast open tone="warning" progress={0.3}>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <ToastTitle>Partial match</ToastTitle>
              <ToastDescription>Statement line matched, but tax code still requires review.</ToastDescription>
            </div>
            <ToastAction altText="Open review">Review</ToastAction>
            <ToastClose />
          </div>
        </Toast>

        <Toast open tone="error" progress={0.15}>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <ToastTitle>Sync failed</ToastTitle>
              <ToastDescription>Three queued mutations remain local until the next retry.</ToastDescription>
            </div>
            <ToastAction altText="Retry sync">Retry</ToastAction>
            <ToastClose />
          </div>
        </Toast>
      </div>
      <ToastViewport className="fixed bottom-4 right-4 flex max-w-[calc(100vw-2rem)] flex-col-reverse gap-2 p-0" />
    </ToastProvider>
  );
}

export const Playground: Story = {
  render: args => (
    <ToastProvider>
      <Toast {...args}>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <ToastTitle>Storybook preview</ToastTitle>
            <ToastDescription>Interactive preview for the Horizon toast primitive.</ToastDescription>
          </div>
          <ToastAction altText="Undo action">Undo</ToastAction>
          <ToastClose />
        </div>
      </Toast>
      <ToastViewport className="fixed bottom-4 right-4 flex max-w-[calc(100vw-2rem)] flex-col-reverse gap-2 p-0" />
    </ToastProvider>
  ),
};

export const ToneMatrix: Story = {
  render: () => <ToastShowcase />,
};

export const StateMatrix: Story = {
  render: () => {
    const states = [
      { label: 'Default', tone: 'info' as const, progress: 0.85, text: 'Toast preview' },
      { label: 'Hover Ref', tone: 'info' as const, progress: 0.7, text: 'Timer paused on hover' },
      { label: 'Focus Ref', tone: 'info' as const, progress: 0.6, text: 'Keyboard focused action' },
      { label: 'Active Ref', tone: 'warning' as const, progress: 0.55, text: 'Action in progress' },
      { label: 'Loading', tone: 'info' as const, progress: 0.4, text: 'Syncing data...' },
      { label: 'Disabled', tone: 'info' as const, progress: 0.3, text: 'Action unavailable', muted: true },
      { label: 'Error', tone: 'error' as const, progress: 0.2, text: 'Sync failed' },
      { label: 'Success', tone: 'success' as const, progress: 0.35, text: 'Changes saved' },
      { label: 'Empty', tone: 'info' as const, progress: undefined, text: 'No message content' },
    ];

    return (
      <ToastProvider>
        <div className="grid max-w-[980px] grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {states.map(state => (
            <Toast key={state.label} open tone={state.tone} progress={state.progress} className={state.muted ? 'opacity-40' : undefined}>
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <ToastTitle>{state.label}</ToastTitle>
                  <ToastDescription>{state.text}</ToastDescription>
                </div>
                {state.label === 'Empty' ? null : <ToastAction altText="Undo action">Undo</ToastAction>}
                <ToastClose />
              </div>
            </Toast>
          ))}
        </div>
        <ToastViewport className="fixed bottom-4 right-4 flex max-w-[calc(100vw-2rem)] flex-col-reverse gap-2 p-0" />
      </ToastProvider>
    );
  },
};
