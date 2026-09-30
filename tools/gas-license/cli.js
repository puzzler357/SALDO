#!/usr/bin/env node
/**
 * gas-license: the seller's console utility until the licence server exists
 * (LICENSING_SPEC.md 10.3).
 *
 *   node tools/gas-license keygen  --kid gas-2026-1
 *   node tools/gas-license issue   --request client.gasreq --plan ANNUAL --customer-id C1 --customer-name "ABC" --out abc.gaslic
 *   node tools/gas-license renew   --license-id GAS-2026-000001 [--paid-on 2027-09-20] --out-dir .
 *   node tools/gas-license clock-reset --license-id ... --activation-id ... --out x.gasclock
 *   node tools/gas-license release --proof old-pc.gasdeact
 *   node tools/gas-license inspect file.gaslic|.gasreq|.gasdeact|.gasclock
 *   node tools/gas-license list
 *
 * Signing: --kid K [--key path]  (passphrase from GAS_LICENSE_PASSPHRASE or a
 * prompt), or --dev for the development key, which only debug builds accept.
 * Journal and keys live in ~/.gas-license unless --journal / --key say
 * otherwise; with --dev, next to the dev key.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

import {
  DEFAULTS, PLAN_MONTHS, PRODUCT, addDays, addMonths, assertLeaseInvariant, assertSellable,
  endOfDay, formatLicenseId, iso, newActivationId, offlineTerms, openEnvelope, rawPublicKey,
  renewalStart, seal, verifyRequest
} from './lib.js';
import { logEvent, nextLicenseSequence, openJournal } from './journal.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const HOME = path.join(os.homedir(), '.gas-license');
const DEV_KEY = path.join(HERE, 'dev', 'dev.key');
const KEYRING = path.join(REPO, 'src-tauri', 'license-keys.json');
const DEV_KEYRING = path.join(REPO, 'src-tauri', 'license-keys.dev.json');

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = { _: [] };
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg.startsWith('--')) {
      const name = arg.slice(2);
      const next = rest[i + 1];
      if (next === undefined || next.startsWith('--')) options[name] = true;
      else options[name] = rest[++i];
    } else {
      options._.push(arg);
    }
  }
  return { command, options };
}

function need(options, name) {
  const value = options[name];
  if (value === undefined || value === true) throw new Error(`Нужен параметр --${name}`);
  return value;
}

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');

async function passphrase() {
  if (process.env.GAS_LICENSE_PASSPHRASE) return process.env.GAS_LICENSE_PASSPHRASE;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question('Пароль ключа подписи: ');
  rl.close();
  return answer;
}

async function signer(options) {
  if (options.dev) {
    return { kid: 'dev', key: crypto.createPrivateKey(fs.readFileSync(DEV_KEY)) };
  }
  const kid = need(options, 'kid');
  const file = options.key ?? path.join(HOME, 'keys', `${kid}.key`);
  const key = crypto.createPrivateKey({ key: fs.readFileSync(file), passphrase: await passphrase() });
  return { kid, key };
}

function journal(options) {
  const file = options.journal ?? (options.dev ? path.join(HERE, 'dev', 'journal.db') : path.join(HOME, 'journal.db'));
  return openJournal(file);
}

function trustedKeys() {
  const keys = {};
  for (const file of [KEYRING, DEV_KEYRING]) {
    if (fs.existsSync(file)) Object.assign(keys, readJson(file));
  }
  return keys;
}

/** Signs a licence payload, records it, writes the file. */
function writeLicense(db, { kid, key }, payload, out, kind) {
  assertLeaseInvariant(payload);
  const text = JSON.stringify(seal(kid, key, payload), null, 2) + '\n';
  fs.writeFileSync(out, text);
  db.prepare(`INSERT INTO issued_files (license_id, activation_id, revision, kind, issued_at, paid_until, lease_until, sha256)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(payload.license_id, payload.activation.activation_id, payload.revision, kind,
      payload.issued_at, payload.paid_until, payload.lease_until, sha256(text));
  console.log(`${kind}: ${out} (ревизия ${payload.revision}, оплачено до ${payload.paid_until ?? 'бессрочно'})`);
}

/** A licence payload from the journal rows (3.2). */
function payloadFor(license, activation, revision, now) {
  return {
    v: 1,
    license_id: license.license_id,
    revision,
    customer_id: license.customer_id,
    customer_name: license.customer_name,
    product: PRODUCT,
    edition: license.edition,
    features: JSON.parse(license.features),
    plan: license.plan,
    activation_mode: license.activation_mode,
    seats: Number(license.seats),
    activation: {
      activation_id: activation.activation_id,
      device_name: activation.device_name,
      device_pubkey: activation.device_pubkey,
      fp: JSON.parse(activation.fp),
      fp_threshold: DEFAULTS.fpThreshold
    },
    issued_at: iso(now),
    paid_until: license.paid_until,
    grace_days: Number(license.grace_days),
    lease_until: license.paid_until === null
      ? null
      : iso(addDays(new Date(license.paid_until), Number(license.grace_days))),
    refresh_after: null,
    max_version: license.max_version
  };
}

const commands = {
  async keygen(options) {
    const kid = need(options, 'kid');
    const dir = options.out ?? path.join(HOME, 'keys');
    const file = path.join(dir, `${kid}.key`);
    if (fs.existsSync(file)) throw new Error(`${file} уже существует`);
    const secret = await passphrase();
    if (secret.length < 12) throw new Error('Пароль ключа — не короче 12 символов');

    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, privateKey.export({
      type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: secret
    }), { mode: 0o600 });
    const raw = rawPublicKey(publicKey);

    if (options.keyring !== false) {
      const keyring = fs.existsSync(KEYRING) ? readJson(KEYRING) : {};
      keyring[kid] = raw;
      writeJson(KEYRING, keyring);
      console.log(`Публичный ключ добавлен в ${path.relative(REPO, KEYRING)}`);
    }
    console.log(`Закрытый ключ: ${file}`);
    console.log('Сделайте две резервные копии на отдельных носителях: без этого ключа');
    console.log('нельзя выпускать файлы для уже проданных копий (3.3).');
  },

  async issue(options) {
    const request = verifyRequest(readJson(need(options, 'request')));
    const sign = await signer(options);
    const db = journal(options);
    const now = options.now ? new Date(options.now) : new Date();
    const out = need(options, 'out');

    if (request.type === 'REBIND') {
      // 7.1: same machine, new device key. Not a transfer.
      const activation = db.prepare('SELECT * FROM activations WHERE activation_id = ? AND license_id = ?')
        .get(request.activation_id, request.license_id);
      if (!activation) throw new Error('Активация из запроса не найдена в журнале');
      const known = JSON.parse(activation.fp);
      const same = ['mg', 'smbios', 'disk'].filter(c => known[c] && known[c] === request.fp[c]).length;
      if (same < DEFAULTS.fpThreshold && !options.force) {
        throw new Error(`Совпадает ${same} из 3 компонентов: это другой компьютер, а не повторная привязка (--force для ручного переноса)`);
      }
      const license = db.prepare('SELECT * FROM licenses WHERE license_id = ?').get(request.license_id);
      const revision = Number(activation.current_revision) + 1;
      db.prepare(`UPDATE activations SET device_name = ?, device_pubkey = ?, fp = ?, current_revision = ?,
                  last_counter = ?, last_seen = ? WHERE activation_id = ?`)
        .run(request.device_name, request.device_pubkey, JSON.stringify(request.fp), revision,
          request.counter, iso(now), activation.activation_id);
      const updated = db.prepare('SELECT * FROM activations WHERE activation_id = ?').get(activation.activation_id);
      writeLicense(db, sign, payloadFor(license, updated, revision, now), out, 'REBIND');
      logEvent(db, 'REBIND', { license_id: license.license_id, activation_id: activation.activation_id, same });
      return;
    }

    if (request.type !== 'ACTIVATE') throw new Error(`Запрос ${request.type} не выпускает лицензию`);

    let license;
    if (options['license-id']) {
      license = db.prepare('SELECT * FROM licenses WHERE license_id = ?').get(options['license-id']);
      if (!license) throw new Error('Лицензия не найдена');
      const used = db.prepare("SELECT count(*) AS n FROM activations WHERE license_id = ? AND status = 'ACTIVE'")
        .get(license.license_id).n;
      if (Number(used) >= Number(license.seats)) throw new Error('MACHINE_LIMIT_REACHED: все места лицензии заняты');
    } else {
      const plan = need(options, 'plan');
      const mode = options.mode ?? 'OFFLINE';
      assertSellable(plan, mode);
      if (mode === 'ONLINE') throw new Error('Онлайн-лицензии выдаёт сервер (этап 4); утилита выпускает OFFLINE');
      const start = options.start ? new Date(options.start) : now;
      const terms = offlineTerms(plan, start);
      license = {
        license_id: formatLicenseId(now.getUTCFullYear(), nextLicenseSequence(db, now.getUTCFullYear())),
        customer_id: need(options, 'customer-id'),
        customer_name: need(options, 'customer-name'),
        plan,
        activation_mode: mode,
        seats: Number(options.seats ?? 1),
        edition: options.edition ?? 'PRO',
        features: JSON.stringify(options.features ? String(options.features).split(',') : []),
        paid_until: terms.paid_until,
        grace_days: DEFAULTS.graceDays,
        max_version: options['max-version'] ?? '1.99.99',
        license_key: request.license_key ?? null
      };
      db.prepare(`INSERT INTO licenses (license_id, customer_id, customer_name, plan, activation_mode, seats,
                  edition, features, paid_until, grace_days, max_version, license_key, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(license.license_id, license.customer_id, license.customer_name, license.plan,
          license.activation_mode, license.seats, license.edition, license.features, license.paid_until,
          license.grace_days, license.max_version, license.license_key, iso(now));
    }

    const activation = {
      activation_id: newActivationId(),
      device_name: request.device_name,
      device_pubkey: request.device_pubkey,
      fp: JSON.stringify(request.fp)
    };
    db.prepare(`INSERT INTO activations (activation_id, license_id, device_name, device_pubkey, fp,
                current_revision, last_counter, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`)
      .run(activation.activation_id, license.license_id, activation.device_name, activation.device_pubkey,
        activation.fp, request.counter, iso(now), iso(now));
    writeLicense(db, sign, payloadFor(license, activation, 1, now), out, 'ACTIVATE');
    logEvent(db, 'ACTIVATE', { license_id: license.license_id, activation_id: activation.activation_id,
      license_key: request.license_key ?? null });
  },

  /** 5.3 + 5.4: extend and re-issue for every active device, no request needed. */
  async renew(options) {
    const sign = await signer(options);
    const db = journal(options);
    const now = options.now ? new Date(options.now) : new Date();
    const license = db.prepare('SELECT * FROM licenses WHERE license_id = ?').get(need(options, 'license-id'));
    if (!license) throw new Error('Лицензия не найдена');
    const months = PLAN_MONTHS[license.plan];
    if (months === null) throw new Error('Бессрочную лицензию не продлевают');

    const paidOn = options['paid-on'] ? new Date(options['paid-on']) : now;
    const start = renewalStart(new Date(license.paid_until), Number(license.grace_days), paidOn);
    const periods = Number(options.periods ?? 1);
    license.paid_until = iso(endOfDay(addMonths(start, months * periods)));
    db.prepare('UPDATE licenses SET paid_until = ? WHERE license_id = ?').run(license.paid_until, license.license_id);

    const outDir = options['out-dir'] ?? '.';
    const activations = db.prepare("SELECT * FROM activations WHERE license_id = ? AND status = 'ACTIVE'")
      .all(license.license_id);
    for (const activation of activations) {
      const revision = Number(activation.current_revision) + 1;
      db.prepare('UPDATE activations SET current_revision = ? WHERE activation_id = ?').run(revision, activation.activation_id);
      const out = path.join(outDir, `${license.license_id}_${activation.activation_id}_r${revision}.gaslic`);
      writeLicense(db, sign, payloadFor(license, activation, revision, now), out, 'RENEW');
    }
    logEvent(db, 'RENEW', { license_id: license.license_id, paid_until: license.paid_until, paid_on: iso(paidOn) });
  },

  /** 6.3: the signed unlock for an offline client stuck in CLOCK_ROLLBACK. */
  async 'clock-reset'(options) {
    const sign = await signer(options);
    const db = journal(options);
    const now = new Date();
    const activation = db.prepare('SELECT * FROM activations WHERE activation_id = ? AND license_id = ?')
      .get(need(options, 'activation-id'), need(options, 'license-id'));
    if (!activation) throw new Error('Активация не найдена');
    const revision = Number(activation.current_revision) + 1;
    db.prepare('UPDATE activations SET current_revision = ? WHERE activation_id = ?').run(revision, activation.activation_id);
    const status = {
      v: 1,
      kind: 'CLOCK_RESET',
      license_id: activation.license_id,
      activation_id: activation.activation_id,
      revision,
      nonce: null,
      issued_at: iso(now),
      high_water_to: options['high-water-to'] ? iso(new Date(options['high-water-to'])) : iso(now)
    };
    const out = need(options, 'out');
    fs.writeFileSync(out, JSON.stringify(seal(sign.kid, sign.key, status), null, 2) + '\n');
    logEvent(db, 'CLOCK_RESET', { activation_id: activation.activation_id, revision });
    console.log(`CLOCK_RESET: ${out} (ревизия ${revision})`);
  },

  /** 7.2: frees the seat on the device's own signed proof. */
  async release(options) {
    const db = journal(options);
    const proof = verifyRequest(readJson(need(options, 'proof')));
    if (proof.type !== 'DEACTIVATE') throw new Error('Это не подтверждение деактивации');
    const activation = db.prepare('SELECT * FROM activations WHERE activation_id = ?').get(proof.activation_id);
    if (!activation) throw new Error('Активация не найдена');
    if (activation.device_pubkey !== proof.device_pubkey) {
      throw new Error('Подтверждение подписано не тем устройством, которому выдана активация');
    }
    db.prepare("UPDATE activations SET status = 'RELEASED', last_seen = ? WHERE activation_id = ?")
      .run(iso(new Date()), activation.activation_id);
    logEvent(db, 'RELEASE', { activation_id: activation.activation_id, via: 'proof', revision: proof.current_revision });
    console.log(`Место освобождено: ${activation.license_id} / ${activation.activation_id}`);
  },

  async inspect(options) {
    const file = options._[0] ?? need(options, 'file');
    const content = readJson(file);
    if ('device_sig' in content) {
      let payload;
      try {
        payload = verifyRequest(content);
        console.log('Подпись устройства: верна');
      } catch (error) {
        payload = JSON.parse(Buffer.from(content.payload, 'base64url').toString('utf8'));
        console.log(`Подпись устройства: НЕВЕРНА (${error.message})`);
      }
      console.log(JSON.stringify(payload, null, 2));
      return;
    }
    const { payload, verified } = openEnvelope(content, trustedKeys());
    console.log(`Ключ: ${content.kid}; подпись: ${verified === null ? 'ключ неизвестен' : verified ? 'верна' : 'НЕВЕРНА'}`);
    console.log(JSON.stringify(payload, null, 2));
  },

  async list(options) {
    const db = journal(options);
    const rows = db.prepare(`SELECT l.license_id, l.customer_name, l.plan, l.activation_mode, l.paid_until,
      a.activation_id, a.device_name, a.status, a.current_revision
      FROM licenses l LEFT JOIN activations a ON a.license_id = l.license_id ORDER BY l.license_id`).all();
    console.table(rows);
  }
};

const { command, options } = parseArgs(process.argv.slice(2));
const run = commands[command];
if (!run) {
  console.log('Команды: keygen, issue, renew, clock-reset, release, inspect, list. Подробности — в начале cli.js.');
  process.exit(command ? 1 : 0);
}
try {
  await run(options);
} catch (error) {
  console.error(`Ошибка: ${error.message}`);
  process.exit(1);
}
