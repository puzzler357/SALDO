/**
 * Checks of the seller-side rules. Run: node --test tools/gas-license/test.js
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';

import {
  addMonths, assertLeaseInvariant, assertSellable, iso, offlineTerms, openEnvelope,
  rawPublicKey, renewalStart, seal, verifyRequest
} from './lib.js';

const d = s => new Date(s);

test('31.01 + 1 month is the last day of February (5.4, test 16)', () => {
  assert.equal(iso(addMonths(d('2027-01-31T00:00:00Z'), 1)), '2027-02-28T00:00:00Z');
  assert.equal(iso(addMonths(d('2028-01-31T00:00:00Z'), 1)), '2028-02-29T00:00:00Z');
  assert.equal(iso(addMonths(d('2026-09-27T16:00:00Z'), 12)), '2027-09-27T16:00:00Z');
});

test('renewal before the end of grace keeps the old paid_until, after it starts on payment (5.4)', () => {
  const paid = d('2027-09-27T23:59:59Z');
  assert.equal(renewalStart(paid, 7, d('2027-09-20T00:00:00Z')), paid);
  assert.equal(renewalStart(paid, 7, d('2027-10-02T00:00:00Z')), paid);
  const late = d('2027-10-20T00:00:00Z');
  assert.equal(renewalStart(paid, 7, late), late);
});

test('MONTHLY + OFFLINE cannot be sold (2.1, test 20)', () => {
  assert.throws(() => assertSellable('MONTHLY', 'OFFLINE'));
  assert.doesNotThrow(() => assertSellable('MONTHLY', 'ONLINE'));
  assert.doesNotThrow(() => assertSellable('QUARTERLY', 'OFFLINE'));
});

test('offline terms: lease = paid + grace, and never beyond it (1, test 15)', () => {
  const terms = offlineTerms('ANNUAL', d('2026-09-27T16:00:00Z'));
  assert.equal(terms.paid_until, '2027-09-27T23:59:59Z');
  assert.equal(terms.lease_until, '2027-10-04T23:59:59Z');
  assert.doesNotThrow(() => assertLeaseInvariant({ plan: 'ANNUAL', grace_days: 7, ...terms }));
  assert.throws(() => assertLeaseInvariant({
    plan: 'ANNUAL', grace_days: 7, paid_until: terms.paid_until, lease_until: '2027-10-05T00:00:00Z'
  }));
  assert.deepEqual(offlineTerms('PERPETUAL', new Date()), { paid_until: null, lease_until: null });
});

test('envelope round trip, and a changed byte fails', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const keys = { k: rawPublicKey(publicKey) };
  const envelope = seal('k', privateKey, { v: 1, a: 1 });
  assert.equal(openEnvelope(envelope, keys).verified, true);
  const bytes = Buffer.from(envelope.payload, 'base64url');
  bytes[bytes.length - 2] ^= 1;
  assert.equal(openEnvelope({ ...envelope, payload: bytes.toString('base64url') }, keys).verified, false);
  assert.equal(openEnvelope(envelope, {}).verified, null);
});

test('a request signed by its own device key verifies; a forged one does not', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const payload = Buffer.from(JSON.stringify({ type: 'ACTIVATE', device_pubkey: rawPublicKey(publicKey) }));
  const signed = { payload: payload.toString('base64url'), device_sig: crypto.sign(null, payload, privateKey).toString('base64url') };
  assert.equal(verifyRequest(signed).type, 'ACTIVATE');
  const other = crypto.generateKeyPairSync('ed25519').privateKey;
  assert.throws(() => verifyRequest({ ...signed, device_sig: crypto.sign(null, payload, other).toString('base64url') }));
});
