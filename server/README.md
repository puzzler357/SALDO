# SALDO Sync Server

Node.js WebSocket server для real-time синхронизации данных SALDO между устройствами в локальной сети.

## Установка

```bash
cd server
npm install
```

## Запуск

### Development (с автоперезагрузкой)
```bash
npm run dev
```

### Production
```bash
npm start
```

## Конфигурация

Создайте файл `.env` на основе `.env.example`:

```bash
cp .env.example .env
```

Доступные переменные:
- `PORT` - порт сервера (по умолчанию 3000)
- `HOST` - хост (по умолчанию 0.0.0.0 для LAN доступа)

## API Endpoints

### WebSocket Events

**Client → Server:**
- `register_device` - регистрация устройства
- `sync_operation` - отправка операции синхронизации
- `heartbeat` - heartbeat для отслеживания статуса

**Server → Client:**
- `devices_updated` - обновление списка устройств
- `sync_operation` - получение операции от другого устройства
- `operation_ack` - подтверждение получения операции
- `operation_history` - история операций для нового клиента

### REST API

**GET /status**
Статус сервера и метрики
```json
{
  "status": "running",
  "connectedDevices": 3,
  "operationHistory": 150,
  "uptime": 3600,
  "timestamp": "2026-02-13T10:00:00.000Z"
}
```

**GET /devices**
Список подключенных устройств
```json
{
  "devices": [
    {
      "id": "device_123",
      "name": "Компьютер 1",
      "socketId": "abc123",
      "connectedAt": "2026-02-13T09:00:00.000Z",
      "lastSeen": "2026-02-13T10:00:00.000Z"
    }
  ]
}
```

**GET /health**
Health check
```json
{
  "status": "ok"
}
```

## Архитектура

```
┌─────────────┐           ┌─────────────┐           ┌─────────────┐
│  Client 1   │◄─────────►│             │◄─────────►│  Client 2   │
│  (Browser)  │  WebSocket│ Sync Server │  WebSocket│  (Browser)  │
└─────────────┘           │   Node.js   │           └─────────────┘
                          │  Socket.IO  │
┌─────────────┐           │             │           ┌─────────────┐
│  Client 3   │◄─────────►│             │◄─────────►│  Client N   │
│  (Browser)  │           └─────────────┘           │  (Browser)  │
└─────────────┘                                     └─────────────┘
```

## Особенности

- ✅ Real-time синхронизация через WebSocket
- ✅ Broadcast операций всем клиентам
- ✅ История операций для новых клиентов (1000 последних)
- ✅ Device discovery и tracking
- ✅ Heartbeat для мониторинга подключений
- ✅ Graceful shutdown
- ✅ CORS поддержка
- ✅ REST API для мониторинга

## Production Deployment

### Systemd Service

Создайте файл `/etc/systemd/system/saldo-sync.service`:

```ini
[Unit]
Description=SALDO LAN Sync Server
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/path/to/SALDO/server
ExecStart=/usr/bin/node index.js
Restart=always
RestartSec=10
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

Запуск:
```bash
sudo systemctl enable saldo-sync
sudo systemctl start saldo-sync
sudo systemctl status saldo-sync
```

### Nginx Reverse Proxy

```nginx
upstream saldo_sync {
    server 127.0.0.1:3000;
}

server {
    listen 80;
    server_name sync.yourcompany.com;

    location / {
        proxy_pass http://saldo_sync;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## Безопасность

⚠️ **Важно для production:**
- Измените `CORS_ORIGIN` на конкретные домены
- Добавьте JWT authentication
- Используйте HTTPS/WSS
- Настройте firewall
- Ограничьте доступ к LAN

## Мониторинг

Метрики доступны через `/status` endpoint. Рекомендуется интегрировать с:
- Prometheus
- Grafana
- PM2 monitoring

## License

MIT


## Допуск устройств (с этапа 7 лицензирования)

Сервер больше не принимает подключения от кого угодно. При подключении он выдаёт
случайный вызов; SALDO отвечает файлом лицензии и вызовом, подписанным ключом
устройства. Устройство допускается, только если:

- лицензия подписана ключом продавца (`src-tauri/license-keys.json`);
- вызов подписан ключом устройства из этой лицензии;
- лицензия действует по датам (оплата с льготными днями, срок файла);
- лицензия принадлежит клиенту этого офиса.

Клиент офиса задаётся переменной `SALDO_SYNC_CUSTOMER_ID` (номер вида `CUST-000001`
из License Manager). Если она не задана, первое устройство, прошедшее проверку,
закрепляет своего клиента в файле `sync-customer.json` рядом с сервером; чтобы
сменить клиента, удалите этот файл.

Пока устройство не прошло проверку, оно не может ни отправлять операции, ни
получать чужие, и через 30 секунд отключается. Операции помечаются сервером:
отправителем считается устройство этого соединения, а не то, что написано в
самой операции. `/devices` убран, `/status` показывает только количество.

| Переменная | Значение |
| --- | --- |
| `SALDO_SYNC_CUSTOMER_ID` | клиент офиса, `CUST-…` |
| `SALDO_LICENSE_KEYS` | файл с публичными ключами продавца (по умолчанию `../src-tauri/license-keys.json`) |
| `SALDO_SYNC_ACCEPT_DEV=1` | принимать лицензии на dev-ключе — только для проверки с отладочной сборкой SALDO |

Браузерная версия SALDO подключиться не сможет: ключ устройства есть только в
настольной версии.

Проверки: `npm test`.
