import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const packageJson = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8')
) as { name?: string; version?: string };

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    // Detect if running inside Tauri
    const isTauri = process.env.TAURI_ENV_DEBUG !== undefined;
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
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        __APP_NAME__: JSON.stringify(packageJson.name || 'gas'),
        __APP_VERSION__: JSON.stringify(packageJson.version || '0.0.0')
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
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
                if (id.includes('/dexie/') || id.includes('/dexie-react-hooks/')) return 'data-vendor';
                if (id.includes('/@tauri-apps/')) return 'tauri-vendor';
                if (id.includes('/socket.io-client/')) return 'realtime-vendor';
                if (id.includes('recharts')) return 'charts-vendor';
                if (id.includes('jspdf')) return 'pdf-vendor';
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
