import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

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
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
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
      },
    };
});
