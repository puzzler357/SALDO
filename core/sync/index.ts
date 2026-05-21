/**
 * Core Sync Module - Система синхронизации по LAN
 * 
 * Экспорт всех компонентов для удобного импорта
 */

// Main service
export { SyncService } from './SyncService';

// Offline support
export { OfflineQueue } from './OfflineQueue';

// Conflict resolution
export { ConflictResolver } from './ConflictResolver';

// Types
export type {
  SyncStatus,
  SyncOperation,
  SyncOperationType,
  QueuedOperation,
  SyncConflict,
  ConflictResolution,
  SyncStats,
  SyncConfig,
  DeviceInfo,
} from './types';
