import type { FullConfig } from '@playwright/test';
import { preview } from 'vite';

export default async function startPreview(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) throw new Error('Playwright requires a preview URL.');
  const { port, hostname } = new URL(baseURL);
  const server = await preview({ preview: { host: hostname, port: Number(port), strictPort: true } });
  return () => server.close();
}
