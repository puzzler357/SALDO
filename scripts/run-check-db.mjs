/**
 * Bundles and runs scripts/check-db.ts under Node.
 *
 * db/sql/schema.ts imports the DDL as './schema.sql?raw', the Vite form. esbuild
 * reads the suffix as part of the file name, so the plugin below strips it and
 * loads the file as text - the same thing Vite does.
 */

import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const outfile = 'node_modules/.cache/check-db.mjs';

const rawImports = {
  name: 'raw-imports',
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, args => ({
      path: path.resolve(args.resolveDir, args.path.slice(0, -'?raw'.length)),
      namespace: 'raw'
    }));
    build.onLoad({ filter: /.*/, namespace: 'raw' }, async args => ({
      contents: await import('node:fs/promises').then(fs => fs.readFile(args.path, 'utf8')),
      loader: 'text'
    }));
  }
};

await build({
  entryPoints: ['scripts/check-db.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  external: ['@sqlite.org/sqlite-wasm'],
  outfile,
  logLevel: 'error',
  plugins: [rawImports]
});

const result = spawnSync(process.execPath, [outfile], { stdio: 'inherit' });
process.exit(result.status ?? 1);
