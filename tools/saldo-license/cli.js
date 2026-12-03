#!/usr/bin/env node
/**
 * saldo-license: SALDO's licences from the console (LICENSING_SPEC.md 10.3).
 *
 * KADRA and SALDO have one licence manager: the server, the License Manager
 * and this utility's code live in KADRA (license-server/ and
 * tools/kdr-license/), with one database for the licences of both. This file
 * only forwards to KADRA's utility with --product SALDO, so the commands stay
 * as they were:
 *
 *   keygen   --kid saldo-2026-3          (public half goes into src-tauri/license-keys.json here)
 *   customer --name "ABC Ltd."
 *   license  --customer CUST-000001 --plan ANNUAL [--mode OFFLINE] ...
 *   issue    --request client.saldoreq [--approve-transfer] ...
 *   release  --proof old-pc.saldodeact
 *   renew    --license-id SALDO-2026-000001 ...
 *   revoke | reissue | clock-reset | inspect | list
 *
 * The full list of options is at the top of KADRA's tools/kdr-license/cli.js.
 * Signing keys stay in ~/.saldo-license/keys; the passphrase comes from
 * SALDO_LICENSE_PASSPHRASE or is asked for. The database is the shared one:
 * ~/.kdr-license/license.db (with --dev: KADRA's tools/kdr-license/dev/license.db).
 *
 * Where KADRA is: LICENSE_MANAGER_DIR (the KADRA folder), otherwise
 * D:\ОК\KADRA next to this repository's D:\Бухучет\SALDO, otherwise ../KADRA.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');

export function licenseManagerDir() {
  const candidates = process.env.LICENSE_MANAGER_DIR
    ? [path.resolve(process.env.LICENSE_MANAGER_DIR)]
    : [path.resolve(REPO, '..', '..', 'ОК', 'KADRA'), path.resolve(REPO, '..', 'KADRA')];
  const found = candidates.find(dir => fs.existsSync(path.join(dir, 'tools', 'kdr-license', 'cli.js')));
  if (!found) {
    console.error(`Ошибка: менеджер лицензий (KADRA) не найден: ${candidates.join('; ')}.`);
    console.error('Укажите папку KADRA в переменной LICENSE_MANAGER_DIR.');
    process.exit(1);
  }
  return found;
}

const args = process.argv.slice(2);
if (!args.includes('--product')) args.push('--product', 'SALDO');
if (args[0] === 'keygen' && !args.includes('--keyring')) {
  args.push('--keyring', path.join(REPO, 'src-tauri', 'license-keys.json'));
}

const cli = path.join(licenseManagerDir(), 'tools', 'kdr-license', 'cli.js');
const result = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit' });
if (result.error) {
  console.error(`Ошибка: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
