import { db } from '../../db/schema';
import type { SyncOperation, QueuedOperation } from './types';

/**
 * Offline Queue - очередь операций для синхронизации
 * Хранит операции CUD (Create, Update, Delete) когда нет подключения к LAN
 */
export class OfflineQueue {
  private static instance: OfflineQueue;
  private queue: QueuedOperation[] = [];
  private maxRetries = 3;

  private constructor() {
    this.loadQueue();
  }

  static getInstance(): OfflineQueue {
    if (!OfflineQueue.instance) {
      OfflineQueue.instance = new OfflineQueue();
    }
    return OfflineQueue.instance;
  }

  /**
   * Загрузить очередь из IndexedDB
   */
  private async loadQueue(): Promise<void> {
    try {
      const saved = localStorage.getItem('offline_queue');
      if (saved) {
        this.queue = JSON.parse(saved);
      }
    } catch (error) {
      console.error('Failed to load offline queue:', error);
      this.queue = [];
    }
  }

  /**
   * Сохранить очередь в localStorage
   */
  private async saveQueue(): Promise<void> {
    try {
      localStorage.setItem('offline_queue', JSON.stringify(this.queue));
    } catch (error) {
      console.error('Failed to save offline queue:', error);
    }
  }

  /**
   * Добавить операцию в очередь
   */
  async enqueue(operation: SyncOperation): Promise<void> {
    const queuedOp: QueuedOperation = {
      ...operation,
      retryCount: 0,
    };

    this.queue.push(queuedOp);
    await this.saveQueue();

    console.log(`[OfflineQueue] Enqueued operation: ${operation.type} ${operation.entity}#${operation.entityId}`);
  }

  /**
   * Получить все операции из очереди
   */
  getAll(): QueuedOperation[] {
    return [...this.queue];
  }

  /**
   * Получить операции, готовые к отправке
   */
  getPending(): QueuedOperation[] {
    return this.queue.filter(op => op.retryCount < this.maxRetries);
  }

  /**
   * Отметить операцию как успешно выполненную и удалить из очереди
   */
  async markComplete(operationId: string): Promise<void> {
    this.queue = this.queue.filter(op => op.id !== operationId);
    await this.saveQueue();

    console.log(`[OfflineQueue] Completed operation: ${operationId}`);
  }

  /**
   * Отметить операцию как неудачную и увеличить счетчик повторов
   */
  async markFailed(operationId: string, error: string): Promise<void> {
    const operation = this.queue.find(op => op.id === operationId);
    if (operation) {
      operation.retryCount++;
      operation.lastAttempt = Date.now();
      operation.error = error;

      if (operation.retryCount >= this.maxRetries) {
        console.error(`[OfflineQueue] Max retries reached for operation ${operationId}: ${error}`);
      }

      await this.saveQueue();
    }
  }

  /**
   * Очистить очередь
   */
  async clear(): Promise<void> {
    this.queue = [];
    await this.saveQueue();
    console.log('[OfflineQueue] Queue cleared');
  }

  /**
   * Получить статистику очереди
   */
  getStats() {
    return {
      total: this.queue.length,
      pending: this.getPending().length,
      failed: this.queue.filter(op => op.retryCount >= this.maxRetries).length,
    };
  }
}
