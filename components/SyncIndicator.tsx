import React, { useState, useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { SyncService } from '../core/sync/SyncService';
import type { SyncStatus } from '../core/sync/types';

export const SyncIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('offline');
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [pendingOps, setPendingOps] = useState(0);
  const { t } = useLanguage();

  useEffect(() => {
    const syncService = SyncService.getInstance();

    // Update sync status
    const handleStatusChange = (status: SyncStatus) => {
      setSyncStatus(status);
      if (status === 'idle') {
        setLastSync(new Date());
      }
    };

    const handleQueueSynced = () => {
      setLastSync(new Date());
      updateStats();
    };

    const updateStats = () => {
      const stats = syncService.getStats();
      setPendingOps(stats.pendingOperations);
    };

    // Subscribe to sync events
    syncService.on('status_changed', handleStatusChange);
    syncService.on('queue_synced', handleQueueSynced);

    // Network status
    const handleOnline = () => {
      setIsOnline(true);
      // Auto-connect when online
      const serverUrl = localStorage.getItem('sync_server_url');
      if (serverUrl) {
        syncService.connect(serverUrl);
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      setSyncStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Initial stats
    updateStats();
    setSyncStatus(syncService.getStatus());

    // Periodic stats update
    const interval = setInterval(updateStats, 10000); // every 10 seconds

    return () => {
      syncService.off('status_changed', handleStatusChange);
      syncService.off('queue_synced', handleQueueSynced);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
    };
  }, []);

  const getStatusColor = () => {
    if (!isOnline) return 'red';
    switch (syncStatus) {
      case 'syncing':
      case 'connecting':
        return 'yellow';
      case 'idle':
        return 'green';
      case 'error':
        return 'red';
      default:
        return 'gray';
    }
  };

  const getStatusText = () => {
    if (!isOnline) return t('status.offline');
    switch (syncStatus) {
      case 'syncing':
        return t('status.syncing');
      case 'connecting':
        return t('status.connecting');
      case 'idle':
        return t('status.online');
      case 'error':
        return t('status.sync_error');
      default:
        return t('status.offline');
    }
  };

  const color = getStatusColor();
  const statusText = getStatusText();

  const tooltipText = () => {
    let text = statusText;
    if (lastSync) {
      text += `\n${t('status.last_sync')}: ${lastSync.toLocaleTimeString()}`;
    }
    if (pendingOps > 0) {
      text += `\n${t('status.pending_operations')}: ${pendingOps}`;
    }
    return text;
  };

  return (
    <div 
      className={`fixed bottom-4 right-4 px-4 py-2 rounded-full shadow-lg text-sm font-medium flex items-center z-50 transition-all cursor-pointer border no-print ${
        color === 'green'
          ? 'bg-light-card dark:bg-dark-card border-[color:var(--mint)] text-[var(--mint)] dark:text-[var(--mint)]'
          : color === 'yellow'
          ? 'bg-light-card dark:bg-dark-card border-[color:var(--amber)] text-[var(--amber)] dark:text-[var(--amber)]'
          : 'bg-[color:var(--coral)]/10 dark:bg-[color:var(--coral)]/50 border-[color:var(--coral)] text-[var(--coral)] dark:text-[var(--coral)]'
      }`}
      title={tooltipText()}
    >
      <span 
        className={`w-2.5 h-2.5 rounded-full mr-2 ${
          color === 'green' 
            ? 'bg-[color:var(--mint)] animate-pulse' 
            : color === 'yellow'
            ? 'bg-[color:var(--amber)] animate-pulse'
            : 'bg-[color:var(--coral)]'
        }`}
      ></span>
      <span className="hidden sm:inline">
        {statusText}
      </span>
      <span className="sm:hidden">
        {syncStatus === 'syncing' ? '⟳' : syncStatus === 'idle' ? '✓' : '✗'}
      </span>
      {pendingOps > 0 && (
        <span className="ml-2 px-2 py-0.5 bg-[color:var(--iris)] text-white rounded-full text-xs">
          {pendingOps}
        </span>
      )}
    </div>
  );
};