import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = fileURLToPath(new URL('./src', import.meta.url));
const test = fileURLToPath(new URL('./test', import.meta.url));

/** Production's CSP (nginx/headers.conf), pointed at the e2e hosts, so Playwright runs the app under it. */
function e2eCsp(): string {
  const conf = readFileSync(new URL('./nginx/headers.conf', import.meta.url), 'utf8');
  const csp = /Content-Security-Policy "([^"]+)"/.exec(conf)?.[1];
  if (!csp) throw new Error('No Content-Security-Policy in nginx/headers.conf');
  return csp
    .replace('https://api.sayedstack.com', 'http://api.test')
    .replace('https://auth.sayedstack.com', 'http://auth.test')
    .replace('frame-src https://sayedstack.com', 'frame-src http://site.test');
}

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve: { alias: { '@': src, '#test': test } },
  server: { port: 5173, strictPort: true },
  preview: {
    port: 4173,
    strictPort: true,
    headers: mode === 'e2e' ? { 'Content-Security-Policy': e2eCsp() } : {},
  },
  build: { sourcemap: true, target: 'es2023' },
  test: {
    // Bound concurrent jsdom + CodeMirror environments so screen queries are not starved by startup.
    maxWorkers: process.env.CI ? 2 : 4,
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
    css: false,
    restoreMocks: true,
    testTimeout: 10_000,
  },
}));
