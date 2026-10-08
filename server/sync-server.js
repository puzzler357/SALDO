/**
 * SALDO LAN sync server: relays operations between the SALDO installations of one
 * office.
 *
 * Every device proves itself before it may send or receive anything
 * (LICENSING_SPEC.md 12.3). On connection the server sends a random
 * challenge; SALDO answers with its licence file and the challenge signed by
 * its device key (src-tauri/src/license/sync_proof.rs). The server accepts it
 * only when:
 *
 *   - the licence is signed by a key SALDO itself trusts (license-keys.json),
 *   - the challenge is signed by the device key named in that licence,
 *   - the licence is within its paid and trusted dates,
 *   - it belongs to this office's customer - fixed by SALDO_SYNC_CUSTOMER_ID,
 *     or by the first device that proves itself, remembered on disk.
 *
 * Until then a connection can do nothing but authenticate, and it is dropped
 * if it does not within AUTH_TIMEOUT_MS. Operations go only to authenticated
 * devices, stamped by the server with the sender's device id and the
 * activation it proved - never taken from the operation itself.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createServer } = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

const DOMAIN = 'SALDO-sync-v1\n';
const AUTH_TIMEOUT_MS = 30_000;
const MAX_HISTORY = 1000;
const ROOM = 'office';

function publicKey(raw) {
  return crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw }, format: 'jwk' });
}

/**
 * Checks a device's proof. Returns the licence payload, or throws with a
 * reason the device is told.
 */
function verifyProof(proof, challenge, keys, now = new Date()) {
  const envelope = proof && proof.license;
  if (!envelope || typeof envelope !== 'object' || typeof proof.device_sig !== 'string') {
    throw new Error('Нет лицензии или подписи устройства');
  }
  const vendorKey = keys[envelope.kid];
  if (!vendorKey) throw new Error('Лицензия подписана неизвестным ключом');

  const bytes = Buffer.from(String(envelope.payload), 'base64url');
  const signedByVendor = crypto.verify(null, bytes, publicKey(vendorKey), Buffer.from(String(envelope.sig), 'base64url'));
  if (!signedByVendor) throw new Error('Подпись лицензии неверна');

  const license = JSON.parse(bytes.toString('utf8'));
  if (license.v !== 1 || license.product !== 'SALDO' || !license.activation) throw new Error('Это не лицензия SALDO');

  const devicePubkey = license.activation.device_pubkey;
  const signedByDevice = crypto.verify(null, Buffer.from(DOMAIN + challenge), publicKey(devicePubkey),
    Buffer.from(proof.device_sig, 'base64url'));
  if (!signedByDevice) throw new Error('Подпись устройства неверна');

  if (license.paid_until) {
    const paidEnd = new Date(license.paid_until).getTime() + Number(license.grace_days || 0) * 86_400_000;
    if (now.getTime() > paidEnd) throw new Error('Срок лицензии истёк');
  }
  if (license.lease_until && now.getTime() > new Date(license.lease_until).getTime()) {
    throw new Error('Срок действия файла лицензии истёк');
  }
  return license;
}

function loadKeys(options) {
  const keys = {};
  for (const file of options.keyFiles) {
    try {
      Object.assign(keys, JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  if (!options.acceptDevKey) delete keys.dev;
  return keys;
}

/**
 * The office's customer: from the environment, or pinned by the first
 * device that proves itself and remembered across restarts.
 */
function customerPin(file, fixed) {
  let pinned = fixed || null;
  if (!pinned && file) {
    try {
      pinned = JSON.parse(fs.readFileSync(file, 'utf8')).customer_id || null;
    } catch {
      pinned = null;
    }
  }
  return {
    get: () => pinned,
    set(customerId) {
      pinned = customerId;
      if (file) fs.writeFileSync(file, JSON.stringify({ customer_id: customerId, pinned_at: new Date().toISOString() }, null, 2));
    }
  };
}

function createSyncServer(options = {}) {
  const settings = {
    keyFiles: options.keyFiles ?? [path.resolve(__dirname, '../src-tauri/license-keys.json')],
    acceptDevKey: options.acceptDevKey ?? false,
    keys: options.keys,
    customerId: options.customerId,
    pinFile: options.pinFile === undefined ? path.resolve(__dirname, 'sync-customer.json') : options.pinFile,
    authTimeoutMs: options.authTimeoutMs ?? AUTH_TIMEOUT_MS,
    log: options.log ?? console.log
  };
  if (settings.acceptDevKey) {
    settings.keyFiles = [...settings.keyFiles, path.resolve(__dirname, '../src-tauri/license-keys.dev.json')];
  }
  const keys = settings.keys ?? loadKeys(settings);
  if (!Object.keys(keys).length) settings.log('[Sync] No licence keys loaded: every device will be refused');
  const pin = customerPin(settings.pinFile, settings.customerId);

  const app = express();
  const httpServer = createServer(app);
  // Any origin may connect - the Tauri webview's origin differs by platform -
  // but nothing happens until the device has proved its licence.
  app.use(cors({ origin: '*' }));
  const io = new Server(httpServer, { cors: { origin: '*', methods: ['GET', 'POST'] } });

  const devices = new Map();
  const history = [];
  const list = () => Array.from(devices.values()).map(({ id, name, connectedAt, lastSeen }) => ({ id, name, connectedAt, lastSeen }));

  io.on('connection', socket => {
    const challenge = crypto.randomBytes(32).toString('base64url');
    const timer = setTimeout(() => {
      if (!devices.has(socket.id)) socket.disconnect(true);
    }, settings.authTimeoutMs);
    socket.emit('auth_challenge', { challenge });

    socket.on('register_device', info => {
      if (devices.has(socket.id)) return;
      let license;
      try {
        license = verifyProof(info && info.proof, challenge, keys);
        const pinned = pin.get();
        if (pinned && pinned !== license.customer_id) throw new Error('Лицензия другой организации');
        if (!pinned) {
          pin.set(license.customer_id);
          settings.log(`[Sync] Office bound to customer ${license.customer_id}`);
        }
      } catch (error) {
        settings.log(`[Sync] Refused ${socket.id}: ${error.message}`);
        socket.emit('auth_failed', { message: error.message });
        socket.disconnect(true);
        return;
      }
      clearTimeout(timer);
      const now = new Date().toISOString();
      devices.set(socket.id, {
        // The app's own device id (audit log, own-operation filtering) is
        // what the client names; the activation next to it is what it proved.
        id: String((info && info.id) || license.activation.activation_id),
        activationId: license.activation.activation_id,
        name: String(license.activation.device_name),
        connectedAt: now,
        lastSeen: now
      });
      socket.join(ROOM);
      socket.emit('registered', { customer_name: license.customer_name, customer_id: license.customer_id });
      io.to(ROOM).emit('devices_updated', list());
      socket.emit('operation_history', history);
    });

    socket.on('sync_operation', operation => {
      const device = devices.get(socket.id);
      if (!device) {
        socket.emit('auth_required');
        return;
      }
      if (!operation || typeof operation !== 'object') return;
      // Whatever the payload says, the sender is the device on this socket.
      const stamped = { ...operation, deviceId: device.id, activationId: device.activationId };
      history.push(stamped);
      if (history.length > MAX_HISTORY) history.shift();
      socket.to(ROOM).emit('sync_operation', stamped);
      socket.emit('operation_ack', { operationId: operation.id, timestamp: new Date().toISOString(), status: 'success' });
    });

    socket.on('heartbeat', () => {
      const device = devices.get(socket.id);
      if (device) device.lastSeen = new Date().toISOString();
    });

    socket.on('disconnect', () => {
      clearTimeout(timer);
      if (devices.delete(socket.id)) io.to(ROOM).emit('devices_updated', list());
    });
  });

  // Counts only: device names are the office's business.
  app.get('/status', (_req, res) => {
    res.json({
      status: 'running',
      connectedDevices: devices.size,
      operationHistory: history.length,
      customerBound: Boolean(pin.get()),
      uptime: process.uptime(),
      timestamp: new Date().toISOString()
    });
  });
  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  return { app, httpServer, io, devices };
}

module.exports = { createSyncServer, verifyProof, DOMAIN };
