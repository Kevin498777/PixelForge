import { defineConfig, devices } from '@playwright/test';

// Browser end-to-end tests against the production build (vite preview), so the
// service worker and the real bundle are tested. Locally they use the Microsoft
// Edge already installed on Windows (no browser download); CI uses Chromium.
const local = !process.env.CI;
const browser = local && process.platform === 'win32' ? { channel: 'msedge' } : {};

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4173/', trace: 'off', acceptDownloads: true },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], ...browser, viewport: { width: 1280, height: 800 } } },
    { name: 'celular', use: { ...devices['Pixel 7'], ...browser } },
  ],
  webServer: {
    command:
      'npm run build -w core && npm run build -w app && npm run preview -w app -- --port 4173 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:4173/',
    reuseExistingServer: local,
    timeout: 180_000,
  },
});
