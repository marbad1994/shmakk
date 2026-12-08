import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Dev: run `SHMAKK_WEB_TOKEN=dev shmakk --web --no-open` in one terminal and
// `SHMAKK_WEB_TOKEN=dev npm run dev` here. The proxy attaches the token so
// the Vite dev server can talk to the real backend with hot reload.
const backend = process.env.SHMAKK_WEB_URL || 'http://127.0.0.1:4317';
const token = process.env.SHMAKK_WEB_TOKEN || '';
const auth = token ? { authorization: `Bearer ${token}` } : undefined;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      // The design system lives in ../src and imports react itself (the theme
      // provider). From there Node walks up to the repo root and finds no
      // react, so point it at this app's copy. String aliases match as a
      // prefix, which also covers react/jsx-runtime and react-dom/client.
      react: path.resolve(import.meta.dirname, 'node_modules/react'),
      'react-dom': path.resolve(import.meta.dirname, 'node_modules/react-dom'),
    },
  },
  build: {
    outDir: path.resolve(import.meta.dirname, '../src/webui/public'),
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: backend, headers: auth },
      '/ws': { target: backend.replace(/^http/, 'ws'), ws: true, headers: auth },
    },
  },
  // `css: true` keeps `?raw` CSS imports (the design system sheet) returning
  // their text in tests. With the default, vitest stubs every `.css` import and
  // the sheet a rendered page carries silently reads as an empty string.
  test: { environment: 'node', include: ['src/**/*.test.ts'], css: true },
});
