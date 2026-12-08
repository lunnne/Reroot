import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { FullConfig } from '@playwright/test';
import { createServer } from 'vite';
export default async function setup(config: FullConfig) {
  await mkdir('.wrangler', { recursive: true });
  const store = await mkdtemp(resolve('.wrangler', 'journey-'));
  process.env.REROOT_TEST_STATE = store;
  execFileSync(
    process.execPath,
    [
      'node_modules/wrangler/bin/wrangler.js',
      ...(process.env.REROOT_LOCAL_BRIEFING_WORKFLOW === '1'
        ? ['--config', 'wrangler.briefing-local.jsonc'] : []),
      'd1',
      'migrations',
      'apply',
      'DB',
      '--local',
      '--persist-to',
      store,
    ],
    { stdio: 'pipe' },
  );
  const port = Number(new URL(config.projects[0]!.use.baseURL!).port);
  const server = await createServer({
    mode: 'journal',
    server: { host: '127.0.0.1', port, strictPort: true },
  });
  await server.listen();
  return () => server.close();
}
