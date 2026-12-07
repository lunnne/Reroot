import { defineConfig } from '@playwright/test';
const port = Number(process.env.REROOT_TEST_PORT ?? 4175) + 1;
export default defineConfig({
  testDir: './tests/journey',
  workers: 1,
  timeout: 60000,
  globalSetup: './tests/journal-preview.ts',
  use: {
    baseURL: 'http://127.0.0.1:' + port,
    viewport: { width: 390, height: 844 },
  },
});
