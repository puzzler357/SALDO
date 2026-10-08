import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { cn } from './primitives/utils';
import { getQueueStats, getPendingOperations, syncQueue } from '../services/syncQueue';
import type { QueuedOperation } from '../services/syncQueue';

type SyncState = 'online' | 'syncing' | 'offline' | 'error';

const stateConfig: Record<
  SyncState,
  { color: string; label: string; pulse: boolean; pulseDuration: string }
> = {
  online: {
    color: 'bg-[var(--mint)]',
    label: 'Synced',
    pulse: true,
    pulseDuration: '2s',
  },
  syncing: {
    color: 'bg-[var(--iris)]',
    label: 'Syncing…',
    pulse: true,
    pulseDuration: '600ms',
  },
  offline: {
    color: 'bg-[var(--amber)]',
    label: 'Offline',
    pulse: false,
    pulseDuration: '0ms',
  },
  error: {
    color: 'bg-[var(--coral)]',
    label: 'Sync error',
    pulse: false,
    pulseDuration: '0ms',
  },
};

export function SyncOrb() {
  const [state, setState] = useState<SyncState>(navigator.onLine ? 'online' : 'offline');
  const [queue, setQueue] = useState<QueuedOperation[]>([]);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [open, setOpen] = useState(false);

  const refreshQueue = async () => {
    try {
      const pending = await getPendingOperations();
      setQueue(pending.slice(0, 20));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const handleOnline = () => setState('online');
    const handleOffline = () => setState('offline');
    const handleSyncing = () => setState('syncing');
    const handleError = () => setState('error');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('saldo:sync-start', handleSyncing);
    window.addEventListener('saldo:sync-complete', () => {
      setState('online');
      setLastSync(new Date());
      refreshQueue();
    });
    window.addEventListener('saldo:sync-error', handleError);

    refreshQueue();

    const interval = setInterval(refreshQueue, 5000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('saldo:sync-start', handleSyncing);
      window.removeEventListener('saldo:sync-complete', handleOnline);
      window.removeEventListener('saldo:sync-error', handleError);
      clearInterval(interval);
    };
  }, []);

  const config = stateConfig[state];

  const handleRetry = async () => {
    if (!navigator.onLine || state === 'syncing') return;
    setState('syncing');
    try {
      await syncQueue();
      setState('online');
      setLastSync(new Date());
    } catch {
      setState('error');
    }
    refreshQueue();
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          className="relative flex h-[18px] w-[18px] items-center justify-center rounded-full"
          aria-label={`Sync status: ${config.label}`}
          title={config.label}
        >
          <span
            className={cn(
              'block h-3.5 w-3.5 rounded-full',
              config.color,
              config.pulse && 'animate-pulse'
            )}
            style={
              config.pulse
                ? { animationDuration: config.pulseDuration }
                : undefined
            }
          />
        </button>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          className={cn(
            'z-50 w-80 rounded-[var(--radius-lg)] border border-[var(--border-hair)]',
            'bg-[var(--bg-elev)] shadow-glass backdrop-blur-xl',
            'p-3 text-sm text-[var(--text-1)]',
            'data-[state=open]:animate-in data-[state=closed]:animate-out',
            'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
            'data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95'
          )}
          sideOffset={6}
          align="end"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hair)] pb-2 mb-2">
            <div className="flex items-center gap-2">
              <span className={cn('h-2.5 w-2.5 rounded-full', config.color)} />
              <span className="font-medium">{config.label}</span>
            </div>
            {lastSync ? (
              <span className="text-xs text-[var(--text-3)]">
                {lastSync.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            ) : null}
          </div>

          {queue.length > 0 ? (
            <div className="space-y-1 max-h-48 overflow-y-auto">
              <p className="text-xs font-medium text-[var(--text-2)] uppercase tracking-wider mb-1">
                Pending ({queue.length})
              </p>
              {queue.map(op => (
                <div
                  key={op.id}
                  className="flex items-center justify-between rounded-md px-2 py-1.5 bg-[var(--bg-surface)] text-xs"
                >
                  <span className="font-medium">{op.entity}</span>
                  <span className="text-[var(--text-3)]">
                    {new Date(op.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-3)] py-1">No pending operations</p>
          )}

          {state === 'error' ? (
            <button
              type="button"
              onClick={handleRetry}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--iris-soft)] px-3 py-1.5 text-xs font-medium text-[var(--iris)] transition hover:bg-[var(--iris)] hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry sync
            </button>
          ) : null}

          <PopoverPrimitive.Arrow className="fill-[var(--bg-elev)]" />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
