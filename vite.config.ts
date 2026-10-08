import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const packageJson = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8')
) as { name?: string; version?: string };

/**
 * The three version numbers used to disagree - package.json 0.0.0,
 * constants.ts 2.0, Cargo.toml 1.0.0 - and the licence checks the version
 * the application reports. A build whose numbers are out of step cannot be
 * verified against a licence, so it fails here instead.
 */
const cargoVersion = /^version\s*=\s*"([^"]+)"/m.exec(
  fs.readFileSync(path.resolve(__dirname, 'src-tauri/Cargo.toml'), 'utf-8')
)?.[1];
const tauriConfVersion = (JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'src-tauri/tauri.conf.json'), 'utf-8')
) as { version?: string }).version;

for (const [where, version] of [
  ['Cargo.toml', cargoVersion],
  ['tauri.conf.json', tauriConfVersion]
] as const) {
  if (version && version !== packageJson.version) {
    throw new Error(
      `Version mismatch: package.json is ${packageJson.version}, ${where} is ${version}`
    );
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    // Detect if running inside Tauri
    const isTauri = process.env.TAURI_ENV_DEBUG !== undefined;
    /**
     * Which shell this bundle is built for.
     *
     * The driver is chosen at runtime, so both normally land in the same
     * dist/ - and a desktop installer then carries a complete working browser
     * copy of SALDO. Extracting dist/ and serving it statically runs the whole
     * application with no Rust behind it, and so with no licence check at all.
     * 'desktop' aliases the web driver to a stub, which drops it, its worker
     * and the sqlite wasm payload from the output.
     */
    const saldoTarget = (process.env.SALDO_TARGET ?? (isTauri ? 'desktop' : 'web')) as
      | 'desktop'
      | 'web';
    return {
      server: {
        port: 3000,
        host: isTauri ? 'localhost' : '0.0.0.0',
        // Tauri expects a fixed port, fail if not available
        strictPort: isTauri,
      },
      // Tauri needs relative paths in production
      base: isTauri ? './' : '/',
      plugins: [react()],
      // The wasm worker imports sqlite-wasm; without the ES format Vite would
      // emit an IIFE worker that cannot use import statements.
      worker: { format: 'es' },
      optimizeDeps: {
        // sqlite-wasm loads its .wasm relative to its own module URL. Pre-bundling
        // rewrites that URL and the fetch then 404s, so it is served as-is.
        exclude: ['@sqlite.org/sqlite-wasm']
      },
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        __APP_NAME__: JSON.stringify(packageJson.name || 'saldo'),
        __APP_VERSION__: JSON.stringify(packageJson.version || '0.0.0')
      },
      resolve: {
        alias: [
          { find: '@', replacement: path.resolve(__dirname, '.') },
          ...(saldoTarget === 'desktop'
            ? [{
                find: /^\.\/driver\.web$/,
                replacement: path.resolve(__dirname, 'db/sql/driver.web.stub.ts')
              }]
            : [])
        ]
      },
      // Tauri: use chromium-based renderer, no need for polyfills
      build: {
        target: isTauri ? ['es2021', 'chrome100', 'safari13'] : 'modules',
        // don't minify for easier debugging of Tauri builds
        minify: isTauri ? 'esbuild' : 'esbuild',
        sourcemap: !!env.TAURI_ENV_DEBUG,
        chunkSizeWarningLimit: 1000,
        rollupOptions: {
          output: {
            manualChunks(id) {
              if (id.includes('node_modules')) {
                if (id.includes('exceljs')) return 'exceljs-vendor';
                if (id.includes('/xlsx/')) return 'xlsx-vendor';
                if (id.includes('/dexie/')) return 'data-vendor';
                if (id.includes('/@tauri-apps/')) return 'tauri-vendor';
                if (id.includes('/socket.io-client/')) return 'realtime-vendor';
                if (id.includes('recharts')) return 'charts-vendor';
                if (id.includes('/@google/genai/')) return 'ai-vendor';
                return 'vendor';
              }

              if (id.includes('/utils/excel.ts') || id.includes('/utils/export.ts')) return 'excel-utils';

              return undefined;
            },
          },
        },
      },
    };
});
