/**
 * Собирает и запускает scripts/check-ledger.ts под Node.
 *
 * Отдельный сборщик нужен по той же причине, что и у check-db: исходники —
 * TypeScript с путями Vite, а Node читает только готовый модуль.
 */

import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';

const outfile = 'node_modules/.cache/check-ledger.mjs';

await build({
  entryPoints: ['scripts/check-ledger.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  logLevel: 'error'
});

const result = spawnSync(process.execPath, [outfile], { stdio: 'inherit' });
process.exit(result.status ?? 1);
