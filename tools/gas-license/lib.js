/**
 * The rules and formats of LICENSING_SPEC.md, as the seller's side applies
 * them. Pure functions only: the CLI and, later, the licence server (stage 3)
 * share this file.
 */

import crypto from 'node:crypto';

export const PRODUCT = 'GAS';

/** Months per plan; PERPETUAL has no term (2.1). */
export const PLAN_MONTHS = { PERPETUAL: null, ANNUAL: 12, QUARTERLY: 3, MONTHLY: 1 };

/** 2.2 defaults. */
export const DEFAULTS = {
  graceDays: 7,
  fpThreshold: 2,
  maxTransfersPerYear: 2
};

export const b64u = bytes => Buffer.from(bytes).toString('base64url');

/** ISO 8601 in UTC without milliseconds, the form the spec shows. */
export const iso = date => date.toISOString().replace(/\.\d{3}Z$/, 'Z');

export const endOfDay = date =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59));

export const addDays = (date, days) => new Date(date.getTime() + days * 86_400_000);

/**
 * Calendar months, clamped to the last day of the target month (5.4):
 * 31.01 + 1 month = 28.02 (29.02 in a leap year).
 */
export function addMonths(date, months) {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1,
    date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return target;
}

/**
 * Where a paid extension starts (5.4). Paid within paid_until + grace: from
 * the old paid_until, so no days are lost. Paid later: from the payment
 * date, so nobody pays for time they did not use.
 */
export function renewalStart(paidUntil, graceDays, paidOn) {
  const graceEnd = addDays(paidUntil, graceDays);
  return paidOn <= graceEnd ? paidUntil : paidOn;
}

/** 2.1: what may be sold. */
export function assertSellable(plan, mode) {
  if (!(plan in PLAN_MONTHS)) throw new Error(`Неизвестный тариф ${plan}`);
  if (mode !== 'ONLINE' && mode !== 'OFFLINE') throw new Error(`Неизвестный режим ${mode}`);
  if (plan === 'MONTHLY' && mode === 'OFFLINE') {
    throw new Error('MONTHLY + OFFLINE не продаётся: без интернета — предоплата минимум 3 месяца одним файлом (2.1)');
  }
}

/**
 * paid_until and lease_until for an OFFLINE term (2.1): the file carries the
 * whole prepaid period, lease = paid + grace.
 */
export function offlineTerms(plan, start, graceDays = DEFAULTS.graceDays) {
  const months = PLAN_MONTHS[plan];
  if (months === null) return { paid_until: null, lease_until: null };
  const paid = endOfDay(addMonths(start, months));
  return { paid_until: iso(paid), lease_until: iso(addDays(paid, graceDays)) };
}

/** The server invariant (1): a file is never trusted longer than paid for. */
export function assertLeaseInvariant(payload) {
  if (payload.paid_until === null) {
    if (payload.lease_until !== null && payload.plan !== 'PERPETUAL') {
      throw new Error('lease_until без paid_until допустим только у бессрочной лицензии');
    }
    return;
  }
  if (payload.lease_until === null) throw new Error('У подписки должен быть lease_until');
  const limit = addDays(new Date(payload.paid_until), payload.grace_days);
  if (new Date(payload.lease_until) > limit) {
    throw new Error(`Нарушен инвариант: lease_until ${payload.lease_until} > paid_until + grace`);
  }
}

/**
 * The signed envelope (3.1). The signature covers the exact payload bytes,
 * so no canonical JSON is needed on either side.
 */
export function seal(kid, privateKey, payload) {
  const bytes = Buffer.from(JSON.stringify(payload), 'utf8');
  return { kid, payload: b64u(bytes), sig: b64u(crypto.sign(null, bytes, privateKey)) };
}

export function publicKeyFromRaw(raw) {
  return crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw }, format: 'jwk' });
}

/** The 32-byte public key as base64url, from a public or a private key. */
export const rawPublicKey = keyObject =>
  (keyObject.type === 'public' ? keyObject : crypto.createPublicKey(keyObject)).export({ format: 'jwk' }).x;

/** Opens an envelope; `verified` is null when the kid is not in `keys`. */
export function openEnvelope(envelope, keys) {
  const bytes = Buffer.from(envelope.payload, 'base64url');
  const key = keys[envelope.kid];
  const verified = key
    ? crypto.verify(null, bytes, publicKeyFromRaw(key), Buffer.from(envelope.sig, 'base64url'))
    : null;
  return { payload: JSON.parse(bytes.toString('utf8')), verified };
}

/** A device request (.gasreq / .gasdeact), checked against the key it names. */
export function verifyRequest(signed) {
  const bytes = Buffer.from(signed.payload, 'base64url');
  const payload = JSON.parse(bytes.toString('utf8'));
  const ok = crypto.verify(null, bytes, publicKeyFromRaw(payload.device_pubkey),
    Buffer.from(signed.device_sig, 'base64url'));
  if (!ok) throw new Error('Подпись устройства в запросе неверна');
  return payload;
}

export const newActivationId = () => `ACT-${crypto.randomBytes(4).toString('hex')}`;

/** GAS-YYYY-NNNNNN, sequential per year. */
export const formatLicenseId = (year, sequence) => `GAS-${year}-${String(sequence).padStart(6, '0')}`;
