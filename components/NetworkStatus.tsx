// ============================================
// Network Status Component
// Shows connection status and sync queue count
// Phase 3: PWA Enhancement
// ============================================

import React, { useState, useEffect } from 'react';
import { Icon } from './Icons';
import { 
  getQueueCount, 
  syncQueue, 
  setupAutoSync,
  getQueueStats 
} from '../services/syncQueue';

export const NetworkStatus: React.FC = () => {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [queueCount, setQueueCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [showDetails, setShowDetails] = useState(false);

  // Update online status
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      updateQueueCount();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Setup auto-sync
    setupAutoSync();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Update queue count periodically
  useEffect(() => {
    updateQueueCount();
    
    const interval = setInterval(updateQueueCount, 5000); // Every 5 seconds
    
    return () => clearInterval(interval);
  }, []);

  const updateQueueCount = async () => {
    try {
      const count = await getQueueCount();
      setQueueCount(count);
    } catch (error) {
      console.error('[NetworkStatus] Failed to get queue count:', error);
    }
  };

  const handleManualSync = async () => {
    if (!isOnline || syncing) return;

    setSyncing(true);
    try {
      await syncQueue();
      setLastSync(new Date());
      await updateQueueCount();
    } catch (error) {
      console.error('[NetworkStatus] Manual sync failed:', error);
    } finally {
      setSyncing(false);
    }
  };

  const loadStats = async () => {
    try {
      const queueStats = await getQueueStats();
      setStats(queueStats);
      setShowDetails(true);
    } catch (error) {
      console.error('[NetworkStatus] Failed to load stats:', error);
    }
  };

  return (
    <div className="relative">
      {/* Status Badge */}
      <div 
        className="flex items-center gap-2 px-3 py-1.5 rounded-full cursor-pointer transition-all hover:shadow-md"
        style={{
          backgroundColor: isOnline ? '#E8F5E9' : '#FFEBEE',
          color: isOnline ? '#2E7D32' : '#C62828'
        }}
        onClick={() => setShowDetails(!showDetails)}
        title={`${isOnline ? 'Online' : 'Offline'}${queueCount > 0 ? ` - ${queueCount} pending` : ''}`}
      >
        {/* Connection Icon */}
        {isOnline ? (
          <Icon name="wifi" className="w-4 h-4" />
        ) : (
          <Icon name="wifi" className="w-4 h-4 opacity-50" />
        )}

        {/* Queue Count Badge */}
        {queueCount > 0 && (
          <span className="flex items-center gap-1 text-xs font-medium">
            <Icon name="cloud" className="w-3.5 h-3.5" />
            {queueCount}
          </span>
        )}

        {/* Syncing Indicator */}
        {syncing && (
          <Icon name="refresh" className="w-3.5 h-3.5 animate-spin" />
        )}

        {/* Status Text (Desktop только) */}
        <span className="hidden sm:inline text-xs font-medium">
          {isOnline ? 'Online' : 'Offline'}
        </span>
      </div>

      {/* Detailed Stats Dropdown */}
      {showDetails && (
        <div 
          className="absolute right-0 mt-2 w-72 rounded-lg shadow-xl border z-50"
          style={{
            backgroundColor: 'white',
            borderColor: '#E0E0E0'
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div 
            className="px-4 py-3 border-b flex items-center justify-between"
            style={{ borderColor: '#E0E0E0' }}
          >
            <div className="flex items-center gap-2">
              {isOnline ? (
                <Icon name="wifi" className="w-4.5 h-4.5" style={{ color: '#2E7D32' }} />
              ) : (
                <Icon name="wifi" className="w-4.5 h-4.5 opacity-50" style={{ color: '#C62828' }} />
              )}
              <h3 className="font-semibold text-sm">
                Network Status
              </h3>
            </div>
            <button
              onClick={() => setShowDetails(false)}
              className="text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text"
            >
              ×
            </button>
          </div>

          {/* Connection Status */}
          <div className="px-4 py-3 border-b" style={{ borderColor: '#E0E0E0' }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-light-textSec dark:text-dark-textSec">Connection</span>
              <span 
                className="text-sm font-medium"
                style={{ color: isOnline ? '#2E7D32' : '#C62828' }}
              >
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>

            {lastSync && (
              <div className="flex items-center justify-between text-xs text-light-textSec dark:text-dark-textSec">
                <span>Last Sync</span>
                <span>{lastSync.toLocaleTimeString()}</span>
              </div>
            )}
          </div>

          {/* Queue Stats */}
          {queueCount > 0 && (
            <div className="px-4 py-3 border-b" style={{ borderColor: '#E0E0E0' }}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-light-textSec dark:text-dark-textSec">Pending Operations</span>
                <span className="text-sm font-bold text-[var(--amber)]">
                  {queueCount}
                </span>
              </div>

              {!stats && (
                <button
                  onClick={loadStats}
                  className="text-xs text-[var(--iris)] hover:underline"
                >
                  View details
                </button>
              )}

              {stats && (
                <div className="mt-2 space-y-1 text-xs text-light-textSec dark:text-dark-textSec">
                  <div className="flex justify-between">
                    <span>Pending:</span>
                    <span>{stats.pending}</span>
                  </div>
                  {stats.syncing > 0 && (
                    <div className="flex justify-between">
                      <span>Syncing:</span>
                      <span>{stats.syncing}</span>
                    </div>
                  )}
                  {stats.failed > 0 && (
                    <div className="flex justify-between text-[var(--coral)]">
                      <span>Failed:</span>
                      <span>{stats.failed}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="px-4 py-3">
            <button
              onClick={handleManualSync}
              disabled={!isOnline || syncing || queueCount === 0}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                backgroundColor: isOnline && queueCount > 0 ? 'var(--iris)' : 'var(--bg-sunken)',
                color: isOnline && queueCount > 0 ? 'white' : 'var(--text-3)'
              }}
            >
              {syncing ? (
                <>
                  <Icon name="refresh" className="w-4 h-4 animate-spin" />
                  Syncing...
                </>
              ) : (
                <>
                  <Icon name="refresh" className="w-4 h-4" />
                  Sync Now
                </>
              )}
            </button>

            {!isOnline && queueCount > 0 && (
              <div className="mt-2 flex items-start gap-2 text-xs text-[var(--amber)] bg-[color:var(--amber)]/12 p-2 rounded">
                <Icon name="alert" className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                <span>
                  Changes will sync automatically when connection is restored
                </span>
              </div>
            )}
          </div>

          {/* Info */}
          <div 
            className="px-4 py-2 text-xs text-light-textSec dark:text-dark-textSec border-t border-[var(--border-hair)] bg-[var(--bg-sunken)]"
          >
            {isOnline ? (
              'All changes are being synced automatically'
            ) : (
              'Working offline - changes are saved locally'
            )}
          </div>
        </div>
      )}

      {/* Click outside to close */}
      {showDetails && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setShowDetails(false)}
        />
      )}
    </div>
  );
};

export default NetworkStatus;
