import type { SyncConflict, ConflictResolution } from './types';
import { newId } from '../../utils/id';

/**
 * Conflict Resolver - разрешение конфликтов при синхронизации
 * 
 * Стратегии разрешения:
 * 1. Last Write Wins (LWW) - побеждает последняя по времени запись
 * 2. First Write Wins (FWW) - побеждает первая запись
 * 3. Manual - требуется ручное разрешение пользователем
 * 4. Merge - попытка автоматического слияния (для совместимых изменений)
 */
export class ConflictResolver {
  private conflicts: SyncConflict[] = [];
  private onConflictCallback?: (conflict: SyncConflict) => void;

  /**
   * Обнаружить конфликт между локальной и удаленной версией
   */
  detectConflict(
    entity: string,
    entityId: string,
    localVersion: any,
    remoteVersion: any,
    localDeviceId: string,
    remoteDeviceId: string
  ): SyncConflict | null {
    // Проверка: есть ли реальные отличия
    if (JSON.stringify(localVersion) === JSON.stringify(remoteVersion)) {
      return null; // Нет конфликта - версии идентичны
    }

    const conflict: SyncConflict = {
      id: newId(`${entity}_${entityId}`),
      entity,
      entityId,
      localVersion,
      remoteVersion,
      localTimestamp: localVersion.updatedAt || localVersion.createdAt || Date.now(),
      remoteTimestamp: remoteVersion.updatedAt || remoteVersion.createdAt || Date.now(),
      localDeviceId,
      remoteDeviceId,
    };

    this.conflicts.push(conflict);
    
    if (this.onConflictCallback) {
      this.onConflictCallback(conflict);
    }

    console.warn(`[ConflictResolver] Conflict detected for ${entity}#${entityId}`);
    
    return conflict;
  }

  /**
   * Разрешить конфликт автоматически (Last Write Wins)
   */
  resolveAutomatic(conflict: SyncConflict): any {
    // Стратегия: Last Write Wins (LWW)
    if (conflict.remoteTimestamp > conflict.localTimestamp) {
      console.log(`[ConflictResolver] Auto-resolved: remote wins (${conflict.entity}#${conflict.entityId})`);
      return conflict.remoteVersion;
    } else {
      console.log(`[ConflictResolver] Auto-resolved: local wins (${conflict.entity}#${conflict.entityId})`);
      return conflict.localVersion;
    }
  }

  /**
   * Разрешить конфликт вручную
   */
  resolveManual(conflictId: string, resolution: ConflictResolution, mergedData?: any): any {
    const conflict = this.conflicts.find(c => c.id === conflictId);
    if (!conflict) {
      throw new Error(`Conflict not found: ${conflictId}`);
    }

    let result: any;

    switch (resolution) {
      case 'local':
        result = conflict.localVersion;
        break;
      case 'remote':
        result = conflict.remoteVersion;
        break;
      case 'merge':
        result = mergedData || this.attemptMerge(conflict);
        break;
      default:
        throw new Error(`Unknown resolution strategy: ${resolution}`);
    }

    // Удалить конфликт из списка
    this.conflicts = this.conflicts.filter(c => c.id !== conflictId);

    console.log(`[ConflictResolver] Manually resolved: ${resolution} (${conflict.entity}#${conflict.entityId})`);

    return result;
  }

  /**
   * Попытка автоматического слияния изменений
   */
  private attemptMerge(conflict: SyncConflict): any {
    const local = conflict.localVersion;
    const remote = conflict.remoteVersion;

    // Простая стратегия слияния: объединить поля
    // Более сложные стратегии можно добавить позже
    const merged = { ...local };

    Object.keys(remote).forEach(key => {
      // Не перезаписываем поля с более новым timestamp
      if (remote[key] !== local[key]) {
        // Берем значение из более новой версии
        if (conflict.remoteTimestamp > conflict.localTimestamp) {
          merged[key] = remote[key];
        }
      }
    });

    console.log(`[ConflictResolver] Attempted auto-merge for ${conflict.entity}#${conflict.entityId}`);

    return merged;
  }

  /**
   * Получить список всех конфликтов
   */
  getConflicts(): SyncConflict[] {
    return [...this.conflicts];
  }

  /**
   * Получить количество конфликтов
   */
  getConflictCount(): number {
    return this.conflicts.length;
  }

  /**
   * Подписаться на уведомления о конфликтах
   */
  onConflict(callback: (conflict: SyncConflict) => void): void {
    this.onConflictCallback = callback;
  }

  /**
   * Очистить все конфликты
   */
  clearConflicts(): void {
    this.conflicts = [];
    console.log('[ConflictResolver] All conflicts cleared');
  }
}
