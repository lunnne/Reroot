import { defineConfig } from '@playwright/test';
// Opt-in review screenshots from an isolated, freshly migrated local database.
// Run with `npm run capture:screens`; output goes to the git-ignored private/ folder.
const port = Number(process.env.REROOT_TEST_PORT ?? 4175) + 2;
export default defineConfig({
  testDir: './tests/capture',
  workers: 1,
  timeout: 120000,
  globalSetup: './tests/journal-preview.ts',
  use: {
    baseURL: 'http://127.0.0.1:' + port,
    viewport: { width: 390, height: 844 },
  },
});
