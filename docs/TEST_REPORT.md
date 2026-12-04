# Milestone 0 verification

Date: 2026-12-04 (Europe/Berlin). Host: Windows with Node.js 22.23.2. The original foundation checks preceded Git initialization. The lockfile uses npm 11.21.3.

| Command | Result |
|---|---|
| `npm exec --yes --package npm@11.21.3 -- npm ci --fetch-retries=0` | Clean install succeeded. npm reported zero known vulnerabilities at install time. |
| `npm run typecheck` | Passed. Generated Worker binding types and checked the strict TypeScript project. |
| `npm run lint` | Passed. |
| `npm test` | 8 JWT tests passed with ephemeral RSA keys and synthetic claims. |
| `npm run db:migrate:local` | Applied `0001_users.sql`. A repeat run had no pending migrations. |
| `npm exec -- wrangler d1 execute DB --local --command 'PRAGMA index_list(users)'` | Found the primary-key index and unique issuer/subject index. |
| `npm run build` | Built client assets and Worker bundle. Rollup warned about two dependency annotations in Zod. |
| `npx playwright install chromium` | Succeeded with `NODE_USE_SYSTEM_CA=1` after the sandbox DNS and default Node TLS checks failed. |
| `npm run test:e2e` | Exit 0, all 7 passed. Four viewport checks (360, 390, 768 and 1440 px) and three JSON denial checks against the built Worker preview. Captured and reviewed the 390 and 1440 px screenshots. |

During setup, npm 10 failed while resolving optional peer dependencies for the patched Vitest. The pinned npm 11 release resolved the dependency tree. An initial dependency audit reported six findings. The updated Vitest version and WS override cleared those findings in the clean-install audit. npm also warned about deprecated development packages and unlisted install scripts for esbuild and workerd.

The managed shell initially denied access to Wrangler's default log directory. The final direct Wrangler checks used `WRANGLER_LOG_PATH=.wrangler/logs`. Vite keeps the local dev registry and logs inside the workspace by default and uses the simulated request geolocation fallback without an external lookup.

Playwright initially found the wrong browser cache inside the managed shell. With the installed Chromium cache selected, all assertions passed, but the managed Windows shell did not finish automatic preview cleanup. The successful exit-0 run used a separately started loopback Vite preview on port 4181, `PLAYWRIGHT_BROWSERS_PATH` pointing to the installed cache, `REROOT_TEST_PORT=4181`, and `REROOT_TEST_REUSE_SERVER=1`. The preview returned HTTP 200 before the suite and was stopped by its launch script.

No Cloudflare account, live Access identity, OpenAI model, job connector, or prompt version was used. Schema version is `0001_users.sql`. Paid runtime API spend was $0. Linux, Codex Cloud, GitHub-hosted CI, private staging and live Access sign-in remain unverified.

## Desktop and Cloud workflow follow-up

On Windows, `npm run verify` exited 0 with generated types, lint, 8 unit tests, local D1 migration check, production build and 7 Playwright tests. The suite started and closed its own preview using Vite's Node API. The run selected an available port and the installed browser cache through environment variables. `bash -n scripts/setup-cloud.sh` passed using Git Bash. The Linux setup requires a clean Cloud run for end-to-end verification.
