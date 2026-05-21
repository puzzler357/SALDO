import { io, Socket } from 'socket.io-client';
import { OfflineQueue } from './OfflineQueue';
import { ConflictResolver } from './ConflictResolver';
import type { 
  SyncStatus, 
  SyncOperation, 
  SyncConfig, 
  SyncStats,
  DeviceInfo 
} from './types';

/**
 * SyncService - основной сервис синхронизации по LAN
 * 
 * Функционал:
 * - WebSocket подключение к серверу синхронизации
 * - Отправка локальных изменений на сервер
 * - Получение и применение изменений от других устройств
 * - Offline-режим с очередью операций
 * - Разрешение конфликтов
 */
export class SyncService {
  private static instance: SyncService;
  private socket: Socket | null = null;
  private status: SyncStatus = 'offline';
  private config: SyncConfig;
  private offlineQueue: OfflineQueue;
  private conflictResolver: ConflictResolver;
  private deviceId: string;
  private syncInterval: NodeJS.Timeout | null = null;
  private listeners: Map<string, Set<Function>> = new Map();

  private constructor() {
    this.config = this.loadConfig();
    this.deviceId = this.getOrCreateDeviceId();
    this.offlineQueue = OfflineQueue.getInstance();
    this.conflictResolver = new ConflictResolver();

    // Подписаться на конфликты
    this.conflictResolver.onConflict((conflict) => {
      this.emit('conflict', conflict);
    });
  }

  static getInstance(): SyncService {
    if (!SyncService.instance) {
      SyncService.instance = new SyncService();
    }
    return SyncService.instance;
  }

  /**
   * Загрузить конфигурацию
   */
  private loadConfig(): SyncConfig {
    const saved = localStorage.getItem('sync_config');
    if (saved) {
      return JSON.parse(saved);
    }

    // Конфигурация по умолчанию
    return {
      port: 3000,
      autoSync: true,
      syncInterval: 30000, // 30 секунд
      retryAttempts: 3,
      retryDelay: 5000, // 5 секунд
    };
  }

  /**
   * Сохранить конфигурацию
   */
  private saveConfig(): void {
    localStorage.setItem('sync_config', JSON.stringify(this.config));
  }

  /**
   * Получить или создать уникальный ID устройства
   */
  private getOrCreateDeviceId(): string {
    let deviceId = localStorage.getItem('device_id');
    if (!deviceId) {
      deviceId = `device_${Date.now()}_${Math.random().toString(36).substring(7)}`;
      localStorage.setItem('device_id', deviceId);
    }
    return deviceId;
  }

  /**
   * Подключиться к серверу синхронизации
   */
  async connect(serverUrl?: string): Promise<void> {
    if (this.socket?.connected) {
      console.log('[SyncService] Already connected');
      return;
    }

    const url = serverUrl || this.config.serverUrl;
    if (!url) {
      console.warn('[SyncService] No server URL configured');
      this.setStatus('offline');
      return;
    }

    this.setStatus('connecting');

    try {
      this.socket = io(url, {
        reconnection: true,
        reconnectionDelay: this.config.retryDelay,
        reconnectionAttempts: this.config.retryAttempts,
      });

      this.setupSocketListeners();

      console.log(`[SyncService] Connecting to ${url}...`);
    } catch (error) {
      console.error('[SyncService] Connection failed:', error);
      this.setStatus('error');
    }
  }

  /**
   * Отключиться от сервера
   */
  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }

    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }

    this.setStatus('offline');
    console.log('[SyncService] Disconnected');
  }

  /**
   * Настроить слушатели событий сокета
   */
  private setupSocketListeners(): void {
    if (!this.socket) return;

    this.socket.on('connect', () => {
      console.log('[SyncService] Connected to server');
      this.setStatus('idle');
      this.emit('connected');

      // Отправить очередь офлайн операций
      this.syncOfflineQueue();

      // Запустить автосинхронизацию
      if (this.config.autoSync) {
        this.startAutoSync();
      }
    });

    this.socket.on('disconnect', () => {
      console.log('[SyncService] Disconnected from server');
      this.setStatus('offline');
      this.emit('disconnected');
    });

    this.socket.on('error', (error) => {
      console.error('[SyncService] Socket error:', error);
      this.setStatus('error');
      this.emit('error', error);
    });

    this.socket.on('sync_operation', async (operation: SyncOperation) => {
      console.log(`[SyncService] Received operation: ${operation.type} ${operation.entity}#${operation.entityId}`);
      await this.applyRemoteOperation(operation);
    });
  }

  /**
   * Отправить локальную операцию на сервер
   */
  async sendOperation(operation: Omit<SyncOperation, 'deviceId' | 'timestamp' | 'userId'>): Promise<void> {
    const fullOperation: SyncOperation = {
      ...operation,
      deviceId: this.deviceId,
      timestamp: Date.now(),
      userId: this.getCurrentUserId(),
    };

    if (this.socket?.connected) {
      try {
        this.socket.emit('sync_operation', fullOperation);
        console.log(`[SyncService] Sent operation: ${operation.type} ${operation.entity}#${operation.entityId}`);
      } catch (error) {
        console.error('[SyncService] Failed to send operation:', error);
        await this.offlineQueue.enqueue(fullOperation);
      }
    } else {
      // Офлайн режим - добавить в очередь
      await this.offlineQueue.enqueue(fullOperation);
    }
  }

  /**
   * Синхронизировать очередь офлайн операций
   */
  private async syncOfflineQueue(): Promise<void> {
    const pending = this.offlineQueue.getPending();
    if (pending.length === 0) return;

    this.setStatus('syncing');

    console.log(`[SyncService] Syncing ${pending.length} offline operations...`);

    for (const operation of pending) {
      try {
        await this.sendOperation(operation);
        await this.offlineQueue.markComplete(operation.id);
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        await this.offlineQueue.markFailed(operation.id, errorMsg);
      }
    }

    this.setStatus('idle');
    this.emit('queue_synced', { count: pending.length });
  }

  /**
   * Применить операцию, полученную с сервера
   */
  private async applyRemoteOperation(operation: SyncOperation): Promise<void> {
    // Игнорировать собственные операции
    if (operation.deviceId === this.deviceId) {
      return;
    }

    // TODO: Применить операцию к локальной БД через Dexie helpers
    // В Phase 1 это заглушка, в следующих фазах будет подключено к db/helpers
    
    this.emit('remote_operation', operation);
  }

  /**
   * Запустить автоматическую синхронизацию
   */
  private startAutoSync(): void {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
    }

    this.syncInterval = setInterval(() => {
      if (this.socket?.connected) {
        this.syncOfflineQueue();
      }
    }, this.config.syncInterval);

    console.log(`[SyncService] Auto-sync enabled (interval: ${this.config.syncInterval}ms)`);
  }

  /**
   * Получить статус синхронизации
   */
  getStatus(): SyncStatus {
    return this.status;
  }

  /**
   * Изменить статус и уведомить подписчиков
   */
  private setStatus(newStatus: SyncStatus): void {
    if (this.status !== newStatus) {
      this.status = newStatus;
      this.emit('status_changed', newStatus);
    }
  }

  /**
   * Получить статистику синхронизации
   */
  getStats(): SyncStats {
    const queueStats = this.offlineQueue.getStats();
    
    return {
      lastSyncTime: this.getLastSyncTime(),
      totalSynced: 0, // TODO: track in future
      pendingOperations: queueStats.pending,
      conflicts: this.conflictResolver.getConflictCount(),
      errors: queueStats.failed,
    };
  }

  /**
   * Обновить конфигурацию
   */
  updateConfig(config: Partial<SyncConfig>): void {
    this.config = { ...this.config, ...config };
    this.saveConfig();

    if (config.autoSync !== undefined && this.socket?.connected) {
      if (config.autoSync) {
        this.startAutoSync();
      } else if (this.syncInterval) {
        clearInterval(this.syncInterval);
        this.syncInterval = null;
      }
    }
  }

  /**
   * Получить текущего пользователя
   */
  private getCurrentUserId(): string {
    // TODO: интеграция с AuthContext
    return localStorage.getItem('current_user') || 'anonymous';
  }

  /**
   * Получить время последней синхронизации
   */
  private getLastSyncTime(): number | null {
    const saved = localStorage.getItem('last_sync_time');
    return saved ? parseInt(saved) : null;
  }

  /**
   * Event emitter
   */
  on(event: string, callback: Function): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(callback);
  }

  off(event: string, callback: Function): void {
    this.listeners.get(event)?.delete(callback);
  }

  private emit(event: string, data?: any): void {
    this.listeners.get(event)?.forEach(callback => callback(data));
  }
}
