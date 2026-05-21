/**
 * Device Discovery - обнаружение устройств в локальной сети
 * 
 * Phase 1: Placeholder для будущей реализации
 * В следующих фазах здесь будет:
 * - mDNS/Bonjour discovery
 * - WebRTC peer-to-peer соединения
 * - Broadcast для обнаружения устройств
 */

import type { DeviceInfo } from '../sync/types';

export class DeviceDiscovery {
  private static instance: DeviceDiscovery;
  private devices: Map<string, DeviceInfo> = new Map();
  private listeners: Set<(devices: DeviceInfo[]) => void> = new Set();

  private constructor() {
    // Placeholder
  }

  static getInstance(): DeviceDiscovery {
    if (!DeviceDiscovery.instance) {
      DeviceDiscovery.instance = new DeviceDiscovery();
    }
    return DeviceDiscovery.instance;
  }

  /**
   * Начать поиск устройств в сети
   * Phase 1: Заглушка
   */
  async startDiscovery(): Promise<void> {
    console.log('[DeviceDiscovery] Discovery not implemented in Phase 1');
    // TODO Phase 2: Реализовать mDNS/WebRTC discovery
  }

  /**
   * Остановить поиск устройств
   */
  stopDiscovery(): void {
    console.log('[DeviceDiscovery] Discovery stopped');
  }

  /**
   * Получить список обнаруженных устройств
   */
  getDevices(): DeviceInfo[] {
    return Array.from(this.devices.values());
  }

  /**
   * Подписаться на обновления списка устройств
   */
  onDevicesChanged(callback: (devices: DeviceInfo[]) => void): void {
    this.listeners.add(callback);
  }

  /**
   * Отписаться от обновлений
   */
  offDevicesChanged(callback: (devices: DeviceInfo[]) => void): void {
    this.listeners.delete(callback);
  }

  /**
   * Уведомить подписчиков об изменениях
   */
  private notifyListeners(): void {
    const devices = this.getDevices();
    this.listeners.forEach(callback => callback(devices));
  }
}
