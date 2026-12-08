import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Keep the local Worker registry writable in managed workspaces.
process.env.CLOUDFLARE_DEV_REGISTRY_PATH ??= fileURLToPath(
  new URL('./.wrangler/dev-registry', import.meta.url),
);
process.env.WRANGLER_LOG_PATH ??= fileURLToPath(
  new URL('./.wrangler/logs', import.meta.url),
);
// No application behavior depends on simulated request geolocation.
process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= 'false';

export default defineConfig(({ command, mode }) => ({
  plugins: [
    react(),
    cloudflare({
      configPath: command === 'serve' && mode === 'journal' &&
        process.env.REROOT_LOCAL_BRIEFING_WORKFLOW === '1'
          ? './wrangler.briefing-local.jsonc' : undefined,
      persistState: process.env.REROOT_TEST_STATE
        ? { path: process.env.REROOT_TEST_STATE }
        : true,
    }),
  ],
}));
