// ============================================
// Sync Queue System - Offline Operations Management
// Phase 3: PWA Enhancement
// ============================================

import Dexie, { Table } from 'dexie';

/**
 * Queue Operation Types
 */
export type OperationType = 'create' | 'update' | 'delete';

/**
 * Queue Operation Status
 */
export type OperationStatus = 'pending' | 'syncing' | 'synced' | 'failed';

/**
 * Queued Operation Interface
 */
export interface QueuedOperation {
  id?: number;
  type: OperationType;
  entity: string; // e.g., 'inventory', 'transactions', 'contacts'
  entityId?: string | number; // ID of the entity being modified
  data: any; // Payload data
  status: OperationStatus;
  timestamp: number;
  retryCount: number;
  error?: string;
  syncedAt?: number;
}

/**
 * SyncQueue Database
 */
class SyncQueueDB extends Dexie {
  queue!: Table<QueuedOperation, number>;

  constructor() {
    super('SALDO_SyncQueue');
    
    this.version(1).stores({
      queue: '++id, status, entity, timestamp, [status+entity]'
    });
  }
}

// Create singleton instance
const db = new SyncQueueDB();

// ============================================
// Queue Operations
// ============================================

/**
 * Add operation to sync queue
 */
export async function queueOperation(
  type: OperationType,
  entity: string,
  data: any,
  entityId?: string | number
): Promise<number> {
  const operation: QueuedOperation = {
    type,
    entity,
    entityId,
    data,
    status: 'pending',
    timestamp: Date.now(),
    retryCount: 0
  };

  const id = await db.queue.add(operation);
  console.log(`[SyncQueue] Queued ${type} operation for ${entity}:`, id);

  // Trigger background sync if available
  if ('serviceWorker' in navigator && 'sync' in (navigator as any).serviceWorker) {
    try {
      const registration = await navigator.serviceWorker.ready;
      await (registration as any).sync.register('sync-queue');
      console.log('[SyncQueue] Background sync registered');
    } catch (error) {
      console.warn('[SyncQueue] Background sync registration failed:', error);
      // Fallback: try to sync immediately
      syncQueue();
    }
  } else {
    // No background sync support - sync immediately if onlin
    if (navigator.onLine) {
      syncQueue();
    }
  }

  return id;
}

/**
 * Get all pending operations
 */
export async function getPendingOperations(): Promise<QueuedOperation[]> {
  return db.queue
    .where('status')
    .equals('pending')
    .or('status')
    .equals('failed')
    .sortBy('timestamp');
}

/**
 * Get operations by entity
 */
export async function getOperationsByEntity(entity: string): Promise<QueuedOperation[]> {
  return db.queue
    .where('entity')
    .equals(entity)
    .toArray();
}

/**
 * Get operations count
 */
export async function getQueueCount(): Promise<number> {
  return db.queue
    .where('status')
    .anyOf(['pending', 'failed'])
    .count();
}

/**
 * Update operation status
 */
export async function updateOperationStatus(
  id: number,
  status: OperationStatus,
  error?: string
): Promise<void> {
  const updates: Partial<QueuedOperation> = {
    status,
    error
  };

  if (status === 'synced') {
    updates.syncedAt = Date.now();
  }

  await db.queue.update(id, updates);
}

/**
 * Increment retry count
 */
export async function incrementRetryCount(id: number): Promise<void> {
  const operation = await db.queue.get(id);
  if (operation) {
    await db.queue.update(id, {
      retryCount: operation.retryCount + 1
    });
  }
}

/**
 * Delete operation from queue
 */
export async function deleteOperation(id: number): Promise<void> {
  await db.queue.delete(id);
}

/**
 * Clear all synced operations
 */
export async function clearSyncedOperations(): Promise<number> {
  const syncedIds = await db.queue
    .where('status')
    .equals('synced')
    .primaryKeys();

  await db.queue.bulkDelete(syncedIds);
  console.log(`[SyncQueue] Cleared ${syncedIds.length} synced operations`);
  
  return syncedIds.length;
}

/**
 * Clear all operations (development only)
 */
export async function clearAllOperations(): Promise<void> {
  await db.queue.clear();
  console.log('[SyncQueue] Cleared all operations');
}

// ============================================
// Sync Logic
// ============================================

/**
 * Maximum retry attempts before marking as failed
 */
const MAX_RETRY_ATTEMPTS = 3;

/**
 * Sync all pending operations
 */
export async function syncQueue(): Promise<{ success: number; failed: number }> {
  console.log('[SyncQueue] Starting sync...');

  if (!navigator.onLine) {
    console.warn('[SyncQueue] Offline - sync aborted');
    return { success: 0, failed: 0 };
  }

  const pending = await getPendingOperations();
  console.log(`[SyncQueue] Found ${pending.length} pending operations`);

  let successCount = 0;
  let failedCount = 0;

  for (const operation of pending) {
    try {
      // Mark as syncing
      await updateOperationStatus(operation.id!, 'syncing');

      // Execute the operation
      await executeOperation(operation);

      // Mark as synced
      await updateOperationStatus(operation.id!, 'synced');
      successCount++;

      console.log(`[SyncQueue] Synced operation ${operation.id}`);
    } catch (error) {
      console.error(`[SyncQueue] Failed to sync operation ${operation.id}:`, error);

      await incrementRetryCount(operation.id!);
      const updatedOp = await db.queue.get(operation.id!);

      if (updatedOp && updatedOp.retryCount >= MAX_RETRY_ATTEMPTS) {
        // Max retries reached - mark as permanently failed
        await updateOperationStatus(
          operation.id!,
          'failed',
          error instanceof Error ? error.message : String(error)
        );
        failedCount++;
      } else {
        // Reset to pending for retry
        await updateOperationStatus(operation.id!, 'pending');
      }
    }
  }

  console.log(`[SyncQueue] Sync complete: ${successCount} success, ${failedCount} failed`);

  // Clean up old synced operations (keep last 100)
  const allSynced = await db.queue.where('status').equals('synced').toArray();
  if (allSynced.length > 100) {
    const toDelete = allSynced
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(0, allSynced.length - 100);
    
    await db.queue.bulkDelete(toDelete.map(op => op.id!));
    console.log(`[SyncQueue] Cleaned up ${toDelete.length} old operations`);
  }

  return { success: successCount, failed: failedCount };
}

/**
 * Execute a queued operation
 * This is where you integrate with your actual API/sync server
 */
async function executeOperation(operation: QueuedOperation): Promise<void> {
  const { type, entity, entityId, data } = operation;

  console.log(`[SyncQueue] Executing ${type} on ${entity}:${entityId}`);

  // TODO: Replace with actual API calls or sync server communication
  // For now, this is a placeholder that simulates network delay

  // Simulate network request
  await new Promise(resolve => setTimeout(resolve, 100));

  // Example: Send to sync server
  // const response = await fetch('http://localhost:3001/sync', {
  //   method: 'POST',
  //   headers: { 'Content-Type': 'application/json' },
  //   body: JSON.stringify({
  //     operation: type,
  //     entity,
  //     entityId,
  //     data
  //   })
  // });
  //
  // if (!response.ok) {
  //   throw new Error(`Sync failed: ${response.statusText}`);
  // }

  // For Phase 3, we'll just log success
  // In Phase 4, integrate with actual sync server
  console.log(`[SyncQueue] Operation executed successfully`);
}

// ============================================
// Auto-sync on Online
// ============================================

/**
 * Setup auto-sync when connection is restored
 */
export function setupAutoSync(): void {
  window.addEventListener('online', () => {
    console.log('[SyncQueue] Connection restored - triggering sync');
    syncQueue();
  });

  window.addEventListener('offline', () => {
    console.log('[SyncQueue] Connection lost - operations will be queued');
  });

  // Listen for service worker messages
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'SYNC_QUEUE') {
        console.log('[SyncQueue] Sync triggered by service worker');
        syncQueue();
      }
    });
  }

  console.log('[SyncQueue] Auto-sync listeners registered');
}

// ============================================
// Statistics
// ============================================

/**
 * Get queue statistics
 */
export async function getQueueStats(): Promise<{
  total: number;
  pending: number;
  syncing: number;
  synced: number;
  failed: number;
  byEntity: Record<string, number>;
}> {
  const all = await db.queue.toArray();

  const stats = {
    total: all.length,
    pending: 0,
    syncing: 0,
    synced: 0,
    failed: 0,
    byEntity: {} as Record<string, number>
  };

  for (const op of all) {
    switch (op.status) {
      case 'pending':
        stats.pending++;
        break;
      case 'syncing':
        stats.syncing++;
        break;
      case 'synced':
        stats.synced++;
        break;
      case 'failed':
        stats.failed++;
        break;
    }

    stats.byEntity[op.entity] = (stats.byEntity[op.entity] || 0) + 1;
  }

  return stats;
}

// ============================================
// Export Database Instance
// ============================================
export { db as SyncQueueDB };
export default {
  queueOperation,
  getPendingOperations,
  getOperationsByEntity,
  getQueueCount,
  updateOperationStatus,
  deleteOperation,
  clearSyncedOperations,
  clearAllOperations,
  syncQueue,
  setupAutoSync,
  getQueueStats
};
