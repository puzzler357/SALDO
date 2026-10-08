# 🚀 Quick Start Guide - SALDO Sync Server

## Запуск сервера синхронизации

### Первый запуск:

```bash
# 1. Перейти в папку сервера
cd server

# 2. Установить зависимости (только первый раз)
npm install

# 3. Запустить сервер
npm start
```

### Сервер запустится на:
- **Порт:** 3001
- **URL:** http://localhost:3001

### Проверка работы:
```bash
# В PowerShell
Invoke-WebRequest http://localhost:3001/status
```

### Endpoints:
- `GET /status` - Статус сервера и список подключенных устройств
- `GET /devices` - Список всех активных устройств
- `GET /health` - Health check endpoint

### WebSocket подключение:
```javascript
import io from 'socket.io-client';

const socket = io('http://localhost:3001');

// Регистрация устройства
socket.emit('register_device', {
  id: 'unique-device-id',
  name: 'My Device'
});

// Синхронизация операции
socket.emit('sync_operation', {
  type: 'CREATE',
  entity: 'transaction',
  data: {...}
});
```

### Остановка сервера:
- Нажмите `Ctrl+C` в терминале

### Автозапуск (Production):
См. [server/README.md](server/README.md) для настройки systemd service

---

**Примечание:** Для Phase 2 testing сервер запускается вручную. В production используйте systemd или PM2.
