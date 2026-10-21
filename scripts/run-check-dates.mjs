/**
 * Собирает scripts/check-dates.ts и запускает его в двух часовых поясах:
 * Ашхабад (UTC+5, восточнее Гринвича) и Нью-Йорк (западнее). Ошибки дат
 * обычно видны только в одном из них, поэтому прогон двойной.
 */

import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';

const outfile = 'node_modules/.cache/check-dates.mjs';

await build({
  entryPoints: ['scripts/check-dates.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  logLevel: 'error'
});

let status = 0;
for (const tz of ['Asia/Ashgabat', 'America/New_York']) {
  const result = spawnSync(process.execPath, [outfile], { stdio: 'inherit', env: { ...process.env, TZ: tz } });
  if (result.status !== 0) status = result.status ?? 1;
}
process.exit(status);
