/**
 * Starts the SALDO LAN sync server. See sync-server.js for what a device must
 * prove before it may sync.
 *
 *   PORT, HOST              where to listen (default 3000 on 0.0.0.0)
 *   SALDO_SYNC_CUSTOMER_ID    the office's customer id (CUST-...); without it the
 *                           first device that proves itself fixes it
 *   SALDO_LICENSE_KEYS        licence public keys (default ../src-tauri/license-keys.json)
 *   SALDO_SYNC_ACCEPT_DEV=1   also accept licences signed with the dev key (testing only)
 */

require('dotenv').config();
const { createSyncServer } = require('./sync-server');

const { httpServer } = createSyncServer({
  customerId: process.env.SALDO_SYNC_CUSTOMER_ID || undefined,
  keyFiles: process.env.SALDO_LICENSE_KEYS ? [process.env.SALDO_LICENSE_KEYS] : undefined,
  acceptDevKey: process.env.SALDO_SYNC_ACCEPT_DEV === '1'
});

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

httpServer.listen(PORT, HOST, () => {
  console.log(`[Sync] SALDO LAN sync server on http://${HOST}:${PORT} - devices must prove a valid licence`);
});

function shutdown(signal) {
  console.log(`[Sync] ${signal} received. Closing server...`);
  httpServer.close(() => process.exit(0));
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
