import { defineConfig } from '@playwright/test';

const port = Number(process.env.REROOT_TEST_PORT ?? 4175);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL },
  globalSetup: process.env.REROOT_TEST_REUSE_SERVER === '1' ? undefined : './tests/preview.ts',
});
