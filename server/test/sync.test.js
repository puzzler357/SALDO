/**
 * The sync server lets in only devices with a valid licence of the office's
 * customer (LICENSING_SPEC.md 12.3), and relays only between them.
 */

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { after, before, describe, test } = require('node:test');
const { io } = require('socket.io-client');
const { createSyncServer, DOMAIN } = require('../sync-server');

const vendor = crypto.generateKeyPairSync('ed25519');
const keys = { 'test-kid': vendor.publicKey.export({ format: 'jwk' }).x };
const day = 86_400_000;

/** A SALDO installation: its device key and the licence the vendor issued to it. */
function device(customerId, { paidUntil = new Date(Date.now() + 30 * day), signer = vendor.privateKey } = {}) {
  const key = crypto.generateKeyPairSync('ed25519');
  const payload = Buffer.from(JSON.stringify({
    v: 1, product: 'SALDO', license_id: 'SALDO-2026-000001', revision: 1, customer_id: customerId, customer_name: customerId,
    plan: 'ANNUAL', activation_mode: 'OFFLINE', seats: 3,
    activation: {
      activation_id: `ACT-${crypto.randomBytes(4).toString('hex')}`, device_name: `PC-${customerId}`,
      device_pubkey: key.publicKey.export({ format: 'jwk' }).x, fp: { mg: 'a', smbios: 'b', disk: 'c' }, fp_threshold: 2
    },
    issued_at: new Date().toISOString(), paid_until: paidUntil.toISOString(), grace_days: 7,
    lease_until: new Date(paidUntil.getTime() + 7 * day).toISOString()
  }));
  const license = { kid: 'test-kid', payload: payload.toString('base64url'), sig: crypto.sign(null, payload, signer).toString('base64url') };
  return {
    proof: challenge => ({
      license,
      device_sig: crypto.sign(null, Buffer.from(DOMAIN + challenge), key.privateKey).toString('base64url')
    })
  };
}

describe('sync server admission', () => {
  let server;
  let url;
  const sockets = [];

  before(async () => {
    server = createSyncServer({ keys, pinFile: null, authTimeoutMs: 500, log: () => {} });
    await new Promise(resolve => server.httpServer.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${server.httpServer.address().port}`;
  });
  after(() => {
    sockets.forEach(s => s.close());
    server.io.close();
    server.httpServer.close();
  });

  /** Connects and answers the challenge; resolves with the socket and the verdict. */
  function join(saldo, tamper = proof => proof) {
    return new Promise(resolve => {
      const socket = io(url, { transports: ['websocket'], reconnection: false });
      sockets.push(socket);
      socket.on('auth_challenge', ({ challenge }) => {
        socket.emit('register_device', { id: 'claimed-id', proof: tamper(saldo.proof(challenge)) });
      });
      socket.on('registered', info => resolve({ socket, ok: true, info }));
      socket.on('auth_failed', ({ message }) => resolve({ socket, ok: false, message }));
    });
  }

  const nextEvent = (socket, name, ms = 1000) => new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), ms);
    socket.once(name, value => { clearTimeout(timer); resolve(value); });
  });

  test('two devices of the same office sync; the first one fixes the office', async () => {
    const a = await join(device('CUST-A'));
    const b = await join(device('CUST-A'));
    assert.equal(a.ok, true);
    assert.equal(b.ok, true);

    const received = nextEvent(b.socket, 'sync_operation');
    a.socket.emit('sync_operation', { id: 'op-1', type: 'create', entity: 'invoice', entityId: 'i1', deviceId: 'forged' });
    const operation = await received;
    assert.equal(operation.id, 'op-1');
    assert.equal(operation.deviceId, 'claimed-id', 'stamped by the server, not trusted from the payload');
    assert.match(operation.activationId, /^ACT-/, 'with the activation the sender proved');
  });

  test('another company is refused', async () => {
    const other = await join(device('CUST-B'));
    assert.equal(other.ok, false);
    assert.match(other.message, /другой организации/);
  });

  test('a licence not signed by the vendor is refused', async () => {
    const forger = crypto.generateKeyPairSync('ed25519');
    const result = await join(device('CUST-A', { signer: forger.privateKey }));
    assert.equal(result.ok, false);
  });

  test('a proof for another challenge is refused', async () => {
    const saldo = device('CUST-A');
    const result = await join(saldo, () => saldo.proof('some-other-challenge-value'));
    assert.equal(result.ok, false);
    assert.match(result.message, /устройства/);
  });

  test('an expired licence is refused', async () => {
    const result = await join(device('CUST-A', { paidUntil: new Date(Date.now() - 30 * day) }));
    assert.equal(result.ok, false);
    assert.match(result.message, /истёк/);
  });

  test('an unauthenticated connection can neither send nor receive, and is dropped', async () => {
    const member = await join(device('CUST-A'));
    const stranger = io(url, { transports: ['websocket'], reconnection: false });
    sockets.push(stranger);
    // Listening from the start: the drop comes on the server's timer, not ours.
    const dropped = nextEvent(stranger, 'disconnect', 3000);
    await nextEvent(stranger, 'auth_challenge');

    const leaked = nextEvent(member.socket, 'sync_operation', 300);
    const refused = nextEvent(stranger, 'auth_required');
    stranger.emit('sync_operation', { id: 'evil', type: 'delete', entity: 'invoice', entityId: 'i1' });
    assert.equal(await leaked, null, 'nothing reached the office');
    assert.notEqual(await refused, null);

    const overheard = nextEvent(stranger, 'sync_operation', 300);
    member.socket.emit('sync_operation', { id: 'private', type: 'update', entity: 'invoice', entityId: 'i2' });
    assert.equal(await overheard, null, 'nothing reached the stranger');

    assert.notEqual(await dropped, null, 'dropped after the auth timeout');
  });

  test('the status page gives counts, not device names', async () => {
    const res = await fetch(`${url}/status`);
    const body = await res.json();
    assert.equal(typeof body.connectedDevices, 'number');
    assert.equal(JSON.stringify(body).includes('PC-'), false);
    assert.equal((await fetch(`${url}/devices`)).status, 404);
  });
});
