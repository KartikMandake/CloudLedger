import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './client/tests',
  globalSetup: './server/tests/fixtures/start-server.js',
  fullyParallel: false,
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:15173', browserName: 'chromium' },
});
