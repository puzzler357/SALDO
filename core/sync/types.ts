/**
 * Типы данных для системы синхронизации
 */

export type SyncStatus = 'idle' | 'connecting' | 'syncing' | 'error' | 'offline';

export type SyncOperationType = 'CREATE' | 'UPDATE' | 'DELETE';

export interface SyncOperation {
  id: string;
  type: SyncOperationType;
  entity: string; // 'account', 'transaction', 'employee', etc.
  entityId: string;
  data: any;
  timestamp: number;
  deviceId: string;
  userId: string;
}

export interface QueuedOperation extends SyncOperation {
  retryCount: number;
  lastAttempt?: number;
  error?: string;
}

export interface SyncConflict {
  id: string;
  entity: string;
  entityId: string;
  localVersion: any;
  remoteVersion: any;
  localTimestamp: number;
  remoteTimestamp: number;
  localDeviceId: string;
  remoteDeviceId: string;
}

export type ConflictResolution = 'local' | 'remote' | 'merge' | 'manual';

export interface SyncStats {
  lastSyncTime: number | null;
  totalSynced: number;
  pendingOperations: number;
  conflicts: number;
  errors: number;
}

export interface DeviceInfo {
  id: string;
  name: string;
  ip: string;
  port: number;
  lastSeen: number;
  isOnline: boolean;
}

export interface SyncConfig {
  serverUrl?: string;
  port: number;
  autoSync: boolean;
  syncInterval: number; // milliseconds
  retryAttempts: number;
  retryDelay: number; // milliseconds
}
