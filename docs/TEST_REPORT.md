# Verification history

## Milestone 1, 2026-12-07

| Command | Observed result |
|---|---|
| `npm run typecheck`, `npm run lint`, `npm test` | PASS on Windows. The offline suite passed 20 tests and skipped two opt-in network tests. Node reported that its SQLite API is experimental. |
| `node node_modules/vitest/vitest.mjs run tests/unit/live-feed.test.ts` with `REROOT_LIVE_FEED=1` | PASS, one live connector test. The Windows host needed its system CA. No credentials were used. |
| `node node_modules/vitest/vitest.mjs run tests/unit/history.test.ts` with `REROOT_LIVE_FEED=1` | The new live case was NOT VERIFIED. The follow-up network permission was declined. The offline cases ran in the default suite. |
| `npm run build` and the two Playwright projects | Earlier standalone runs passed the production build, seven built-preview tests and two isolated journal tests. |

The journal tests apply all migrations to a fresh local D1 directory. Only synthetic identity and CV data enter browser test storage. The optional real-job test reads two source lines into an in-memory SQLite fixture. Paid AI usage was $0. The provider reconciliation tests use controlled responses. Live OpenAI output, production Access and Codex Cloud execution were not verified.

## Milestone 0 verification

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

## Milestone 2A — Arbeitnow bounded pagination and ranking

Branch `feature/arbeitnow-search-coverage`. Only the relevant checks were run on Windows.

| Command | Result |
|---|---|
| `npm run typecheck` | Exit 0. |
| `npx eslint src tests` | Clean after fixing three findings. |
| `npx vitest run tests/unit` | 49 passed, 2 skipped (live-feed tests skipped by default). 29 new tests in `tests/unit/arbeitnow.test.ts` use synthetic fetch stubs: page-2-only match, page limits, cross-page duplicates, hostile or invalid next links, malformed or schema-invalid responses, first and later page errors, byte, record and deadline limits, ranking, umlauts, filters and empty results. |

NOT RUN: `npm run verify` (left to GitHub Actions on push), Playwright, `npm run build`. NOT VERIFIED: any live Arbeitnow request, since no owner network approval was given. The pagination contract was read from the provider's public documentation page. No AI call or paid spend. The Korean UI was type-checked but not viewed in a browser.

## Milestone 2B — Adzuna provider and Arbeitnow 300-row regression

Branch `feature/adzuna-discovery`. Only targeted checks were run on Windows. Main CI for the merged PR #3 had passed before work started.

| Command | Result |
|---|---|
| `npm run typecheck` | Exit 0. |
| `npx eslint src tests` | Clean. |
| `npx vitest run tests/unit` | 77 passed, 2 skipped (live-feed tests are skipped by default). New: `tests/unit/adzuna.test.ts` covers missing or malformed credentials without any request, German query and location encoding, ID and link validation, empty and malformed responses, 401/403/429/404/5xx, timeout, size and row caps, no key or URL in errors, provider status and selection through the API, and unchanged Arbeitnow default. `tests/unit/arbeitnow.test.ts` adds a 300-row first-page fixture, truncation of an oversized page and preserved earlier results. |

NOT RUN: `npm run verify`, Playwright and build (left to CI). NOT VERIFIED: any live Adzuna request (no credentials were created or requested), any live Arbeitnow request, and the new selector in a browser. No paid AI calls.

## Milestone 2C — unified discovery

Branch `feature/unified-job-discovery`. Targeted checks only, on Windows. Main CI for PR #5 had passed before work started.

| Command | Result |
|---|---|
| `npm run typecheck` | Exit 0. |
| `npx eslint src tests` | Clean. |
| `npx vitest run tests/unit` | 91 passed, 2 skipped (live-feed tests are skipped by default). New `tests/unit/discovery.test.ts` (13 tests): combined success with source labels and counts, one request per provider, disabled provider with no request, one-sided failures with fixed error codes only, total failure, empty versus partial, overall deadline, unexpected exceptions, exact-URL merging with kept attribution, case-different paths, ports, extra parameters and identical titles staying separate, API shape for `all` and unchanged single-provider and default behaviour. `tests/unit/arbeitnow.test.ts` adds case-sensitive canonicalization checks. |

NOT RUN: `npm run verify`, Playwright and build (CI). The manual job form was not changed, and the existing manual-input tests were part of the unit run. NOT VERIFIED: live Adzuna and Arbeitnow requests, and the new UI in a browser. No credentials were requested and no paid AI call was made.

## Milestone 2D — personal shortlist and synthetic evaluation

Branch `feature/personal-shortlist`. Targeted checks only, on Windows. Main CI for PR #7 had passed before work started.

| Command | Result |
|---|---|
| `npm run typecheck` | Exit 0. |
| `npx eslint src tests` | Clean. |
| `npx vitest run tests/unit` | 119 passed, 2 skipped (live-feed tests are skipped by default). New: `shortlist-eval.test.ts` runs 14 synthetic cases (transferable skill, preferred gaps, missing German level, unknown credential, schedule conflict, unknown salary, undecided condition, stale profile, no evidence, removed evidence, false keyword overlap, injection-like text, unrelated role, unclassified lines) plus determinism, shortlist membership, suggestion-only and injection checks. `shortlist.test.ts` covers the five-item limit without padding, dismissed exclusion, tie-break order independent of input order, stale and removed evidence, unconfirmed facts not used as evidence, next-action references, undecided conditions, and unchanged recommendation wording. |
| `npm run build` then `REROOT_TEST_PORT=4290 npx playwright test --config playwright.journal.config.ts` | Build exit 0. 2 passed (CV import and synthetic journal reload journey). The default port 4176 was already in use on this machine, so another port was used. |

NOT RUN: `npm run verify` and the foundation Playwright suite (left to CI). NOT VERIFIED: any real job, real evidence or live AI. The owner protocol in [OWNER_EVALUATION.md](OWNER_EVALUATION.md) has not been run, and no UI screenshot was reviewed. No paid AI calls, provider requests or schema changes.

## Milestone 2E — private application tracker

Branch `feature/application-tracker`. Targeted checks only, on Windows. Main CI for PR #9 had passed before work started.

| Command | Result |
|---|---|
| `npm run typecheck` | Exit 0. |
| `npx eslint src tests` | Clean. |
| `npx vitest run tests/unit` | 131 passed, 2 skipped (live-feed tests are skipped by default). New `applications.test.ts` (12 tests) runs the real migrations on SQLite and the real routes: migration over existing journal rows, database constraints (owner FK, uniqueness, status, date format, field length), create and reload persistence, duplicate and stale-revision protection, update with Berlin dates, transition, correction and date validation, removal with confirmation that keeps the job, independence from job disposition, tracking an incomplete review, cross-owner create, update and remove denied, client-supplied owner and unknown fields rejected. `history.test.ts` now applies migration 0004 as well. |
| `npm run build` then `REROOT_TEST_PORT=4290 npx playwright test --config playwright.journal.config.ts` | Build exit 0. 3 passed: the new tracker journey (create from a job, edit, reload, delete, job remains, 390 px width), the CV import journey and the journal journey. The default port 4176 was occupied locally. The setup applied all four migrations with Wrangler's local D1. |

NOT RUN: `npm run verify` and the foundation Playwright suite (CI). NOT VERIFIED: production-like D1 behaviour of the foreign key, any real owner use, and live AI or providers. No paid AI calls and no external requests.

## Milestone 2F — application preparation and drafts

Codex Cloud on Linux, branch `feature/application-preparation` from remote main `9bb29d53bdcced39982ee9e154791a29524a55ec`. Used Node 22.23.2 and npm 11.21.3 in a writable task directory, with no Access or provider secrets. The first `bash scripts/setup-cloud.sh` run stopped because the environment's Node version differed. With the pinned toolchain it completed `npm ci`, then failed at Chromium system dependency installation (`su: Authentication failure`). `npx --no-install playwright install chromium` installed the browser in a task-local cache and the existing system libraries were sufficient.

| Command | Result |
|---|---|
| `npm run typecheck` | Exit 0. |
| `npm run lint` | Exit 0. |
| `npx --no-install vitest run tests/unit/preparation.test.ts tests/unit/applications.test.ts tests/unit/history.test.ts tests/unit/shortlist.test.ts tests/unit/shortlist-eval.test.ts` | 55 passed and one opt-in live test skipped. Coverage includes scaffolds in both languages, current reviewed evidence, injected instructions treated as listing text, invalid IDs, migration over existing rows, owner isolation, bounded draft fields, stale writes and reviews, and cascade deletion. |
| `npm run db:migrate:local` | All five migrations applied to local D1. |
| `npm run build` | Exit 0. Rollup stripped misplaced purity annotations from Zod and completed both bundles. |
| `REROOT_TEST_PORT=4290 npx --no-install playwright test --config playwright.journal.config.ts tests/journey/applications.spec.ts tests/journey/journal.spec.ts tests/journey/preparation.spec.ts` | Three passed with locally migrated D1. The draft journey covers job review navigation, selected evidence, English scaffold editing, explicit owner review, clipboard, exact text download, reload, stale status, deletion and no horizontal overflow at 390 px. |

The full `npm run verify` matrix is delegated to GitHub Actions. Remote Access, hosted D1, real-owner workflows, live providers and paid AI remain outside this run. No deployment, external transmission of draft content or provider spend occurred.

## Milestone 3A — Growth Navigation

Codex Cloud on Linux, branch `feature/growth-navigation` from merge commit `661bf303e16425ca31e53a9af6c3a26ec1374d0d`. The branch started after both platforms passed on merged main in [run 48142723148](https://github.com/lunnne/Reroot/actions/runs/48142723148). Reused the pinned Node 22.23.2, npm 11.21.3, locked dependencies and Chromium cache installed during Milestone 2F. No provider or Access credentials were used.

| Command | Result |
|---|---|
| `npm run typecheck` | Exit 0. |
| `npm run lint` | Exit 0. |
| `npx --no-install vitest run tests/unit/growth.test.ts tests/unit/applications.test.ts tests/unit/history.test.ts tests/unit/arbeitnow.test.ts tests/unit/preparation.test.ts` | 67 passed, one opt-in live test skipped. Coverage includes repeated skills, canonical duplicates, the four-to-five-vacancy threshold, exclusions, ambiguous labels, status breakdown, owner isolation, revision checks and completion without profile changes. |
| `npm run db:migrate:local` | Applied migration 0006 over the existing local database. The isolated browser runner also applied all migrations to a fresh local D1 directory. |
| `npm run build` | Exit 0. The dependency purity annotation warnings from Zod also appeared in Milestone 2F. |
| `REROOT_TEST_PORT=4290 npx --no-install playwright test --config playwright.journal.config.ts tests/journey/growth.spec.ts tests/journey/preparation.spec.ts tests/journey/journal.spec.ts` | Three passed. The new journey covers sample selection, ambiguous label confirmation, acceptance, editing, explicit completion, separate profile confirmation, reload, stale retention, deletion and no horizontal overflow at 390 px. |

The full `npm run verify` matrix is delegated to GitHub Actions. Remote Access, hosted D1, real-owner workflows, live providers and paid AI were outside this run. No deployment, external messages or spend.

## Milestone 3B.1 — manual career briefing

Codex Cloud on Linux, `feature/manual-career-briefing` from `ccc9d3be37c0d302c5446895b7e5c29237b8a827`. Windows and Ubuntu passed on the merged commit in [run 48146756280](https://github.com/lunnne/Reroot/actions/runs/48146756280). Reused the pinned Node 22.23.2, npm 11.21.3, Wrangler 4.171.0, locked dependencies and Chromium cache. Used synthetic records and empty provider and Access credentials.

| Command | Result |
|---|---|
| `npm run typecheck` and `npm run lint` | Both exit 0. |
| `npx --no-install vitest run tests/unit/briefing.test.ts tests/unit/growth.test.ts tests/unit/applications.test.ts tests/unit/history.test.ts tests/unit/shortlist.test.ts` | 42 passed and one opt-in provider test skipped. Seven briefing cases cover concurrent starts, retry keys, owner and same-origin isolation, duplicate finalization, failure and resume, expired-lease fencing, stale input, past Berlin dates, deletion and provider-free empty results. |
| `npm run db:migrate:local` | Migration 0007 applied over the existing local database. The isolated browser runners also applied all migrations to fresh database directories. |
| `npm run build` | Worker and browser bundles built successfully. Rollup stripped dependency purity annotations as in earlier milestones. |
| `REROOT_TEST_PORT=4290 npx --no-install playwright test --config playwright.journal.config.ts tests/journey/briefing.spec.ts tests/journey/journal.spec.ts tests/journey/growth.spec.ts` | Three passed with the default D1 runner, including briefing creation, reload, stale display and deletion at 390 px. |
| `REROOT_LOCAL_BRIEFING_WORKFLOW=1 REROOT_TEST_PORT=4292 npx --no-install playwright test --config playwright.journal.config.ts tests/journey/briefing.spec.ts` | One passed with the locally simulated Workflow binding. The same browser flow reached five D1 checkpoints without calling the manual resume endpoint. |

Cloudflare's [local development](https://developers.cloudflare.com/workflows/build/local-development/) and [Workers API](https://developers.cloudflare.com/workflows/build/workers-api/) documentation guided the local binding trial. No hosted Workflow execution or remote durability was tested. Full `npm run verify` runs in GitHub Actions. No deploy, cron, provider call, paid AI or external send.

## Milestone 3B.2 — Berlin-local scheduling

Codex Cloud on Linux, `feature/scheduled-briefing` from `a5eab1e737edae8c7f7680d62504e868f29bd603`. The merged baseline passed Windows and Ubuntu in [run 48151516244](https://github.com/lunnne/Reroot/actions/runs/48151516244). Reused the pinned Node 22.23.2, npm 11.21.3, Wrangler 4.171.0, installed dependencies and Chromium cache. Used synthetic fixtures and empty provider and Access credentials.

| Command | Result |
|---|---|
| `npm run typecheck` and `npm run lint` | Both exit 0. |
| `npx --no-install vitest run tests/unit/briefing-schedule.test.ts tests/unit/briefing.test.ts tests/unit/growth.test.ts tests/unit/applications.test.ts tests/unit/history.test.ts tests/unit/shortlist.test.ts` | 53 passed, one opt-in provider test skipped. Coverage includes Berlin gap and repeat times, missed days, conflicts, concurrent ticks, tenant and revision checks, opt-out fencing, lease recovery, configuration and permission gates, timeout, partial discovery and archive preservation. |
| `npm run db:migrate:local` | Migration 0008 applied to an existing local database. The browser runner also applied all migrations to fresh databases. |
| `npm run build` | Both bundles built. The existing Rollup purity-annotation warnings from Zod also appeared. |
| `REROOT_TEST_PORT=4290 npx --no-install playwright test --config playwright.journal.config.ts tests/journey/briefing.spec.ts tests/journey/scheduled-briefing.spec.ts tests/journey/growth.spec.ts` | Three passed with the default D1 runner. |
| `REROOT_LOCAL_BRIEFING_WORKFLOW=1 REROOT_TEST_PORT=4292 npx --no-install playwright test --config playwright.journal.config.ts tests/journey/briefing.spec.ts tests/journey/scheduled-briefing.spec.ts` | Two passed with the manual Workflow binding available. Scheduled ticks still use the local D1 dispatcher. |

The browser schedule journey covers opt-in, separate search confirmation, planned and last-run states, a blocked source result, duplicate ticks, reload and opt-out at 390 px. The provider review fetched public documentation pages only. No live search, hosted scheduling, paid AI, external send or deployment ran. The full `npm run verify` matrix is delegated to GitHub Actions.

## Milestone 4A — Editorial experience

Local Windows run, `feature/editorial-experience` from `a188551`, synthetic fixtures, no provider or Access credentials.

| Command | Result |
|---|---|
| `npm run typecheck`, `npx eslint .` | Exit 0, no findings. |
| `npx vitest run` | 169 passed, 2 skipped. |
| `npm run build` | Built. |
| `REROOT_TEST_PORT=4290 npx playwright test --config playwright.journal.config.ts` | 10 passed. The new `editorial.spec.ts` checks the true empty Daily state (real API response blanked in the test), no horizontal overflow at 360, 390, 768 and 1440 px, skip link, focus outline, 44 px targets, keyboard navigation, and real records with long German and Korean text. It also checks overflow for research, applications, growth and briefing at 360 and 1440 px. |
| `REROOT_TEST_PORT=4290 npx playwright test` | 7 passed (foundation). |

Screenshots were opened for Daily at 390 px (empty) and Daily with records at 360, 768 and 1440 px, and for the research screen at 360 px. The other captures exist but were not individually reviewed. Owner visual signoff is outstanding. Full `npm run verify` runs in CI.

## Milestone 4B — Owner walkthrough and evaluation readiness

Local Windows run, `feature/owner-walkthrough` from `c4a15e9`, synthetic fixtures only, no provider or Access credentials. Merged-main baseline: Verify run 48169697833 passed on both platforms.

| Command | Result |
|---|---|
| `npm run typecheck` | Exit 0. |
| `npx eslint .` | Clean. A first run flagged ten `no-undef` errors in the new script; fixed with a global declaration, not a rule change. |
| `npx vitest run` | 184 passed, 2 skipped. The 15 new tests cover empty, all-missing, zero-shortlist, fewer-than-five, precision at five, optimistic and cautious status, blockers, invalid input, the empty template, the `private/` ignore rule, refusal of tracked paths and value-free error output. |
| `npm run build` | Built. |
| `REROOT_TEST_PORT=4290 npx playwright test --config playwright.journal.config.ts` | 12 passed, including contrast on eight screens (lowest rendered ratio 6.2:1), hover states, the focus ring and checkbox size. Run against the previous stylesheet, the hover assertion failed with 90 findings; after the fix it passes. |
| `REROOT_TEST_PORT=4290 npx playwright test` | 7 passed (foundation). |
| `REROOT_TEST_PORT=4290 npm run capture:screens` | 2 passed on the last four runs (48 images, no horizontal overflow at 360, 390, 768, 1440). One earlier run failed once and did not reproduce; the cause is unknown. |

Eight captures were opened and read; findings are in DESIGN_SPEC section 7. No real record, live provider, paid model, hosted environment or deployment was used. Full `npm run verify` runs in CI.

## Milestone 5A.1 — Guarded AI activation readiness

Local Windows run, `feature/ai-readiness`, synthetic data and mocked transport only. No key, no network call to any model API, no price. Baseline: main after PR #23, Verify run 48178974077 passed on both platforms.

| Command | Result |
|---|---|
| `npm run typecheck`, `npx eslint .` | Exit 0, clean. |
| `npx vitest run` | 250 passed, 2 skipped. New: `ai-readiness.test.ts` (strict-subset conformity of all four schemas and a checker that rejects bad schemas, policy and placeholder rejection, the documented sample staying invalid, refusal/incomplete/failed/non-JSON parsing, input budget, semantic checks), nine accounting and request-shape tests in `history.test.ts`, and `ai-contract-eval.test.ts`. Run against the previous gateway code, four of the new accounting tests fail (non-standard tier, cache writes, request shape, oversized input). |
| `npm run eval:ai-contract` | 26 passed. Contract result: 24 of 24 as specified; 6 accepted, 18 rejected; unsupported answers accepted 0 of 18; valid answers rejected 0 of 6; per task cv 6/6, interview 3/3, insights 6/6, match 6/6, envelope 3/3. The fixtures were written with the checks, so this verifies the rules, not model behavior. |
| `npm run build`; `REROOT_TEST_PORT=4290` journal Playwright | Built; 12 passed. |
| `REROOT_TEST_PORT=4290 npx playwright test` | 7 passed (foundation). |

A pre-existing time bomb was found and fixed: `tests/unit/briefing.test.ts` mixed an injected clock with the real clock and failed from 2026-12-09 (Berlin) on, also on clean main. It failed four of four reruns before the fix and passes after. Not run: any live request (see [AI_LIVE_SMOKE_PROTOCOL.md](AI_LIVE_SMOKE_PROTOCOL.md)), full `npm run verify` (CI).

## Milestone 5B.1 — private release safety, 2026-12-09

Host: Windows, Node.js 22.23.2. No network, key, hosted resource or real data was used.

| Command | Observed result |
|---|---|
| `npm run typecheck` | PASS (exit 0) |
| `npx eslint .` | PASS (clean) |
| `npx vitest run` | PASS, 318 passed, 2 skipped (opt-in network tests). New files: `access-routes` 27, `privacy` 12, `cross-owner` 4, `backup-restore` 16, plus 5 smoke-guard cases in `history.test.ts`. |
| `npm run build`, then `REROOT_TEST_PORT=4290 npx playwright test --config playwright.journal.config.ts` | PASS, 13 of 13 including `z-data-reset.spec.ts` (export is private JSON, cross-site reset refused, reset blocked until the phrase matches, workspace empty afterwards). The reset spec runs last because it deletes the shared synthetic workspace. |
| `npx wrangler d1 migrations apply DB --local --persist-to private/demo-state`, then `npm run db:backup` backup, restore, overwrite attempt and remote attempt on a synthetic row set | Backup and restore verified (integrity ok, 0 foreign-key violations, 8 migrations, ledger 1 row / 250000 micro-USD held); the second restore was refused ("never overwritten"); the remote target was refused. Demo files were deleted afterwards. |

Foundation Playwright (`npx playwright test`, same port) passed 7 of 7. Not run: `npm run verify` locally (CI), hosted Access, hosted D1, real deletion, any live AI call. Windows file locking can block a backup while a process holds the state file.

## Milestone 6B — Deep Identity Intelligence, 2026-12-09

Host: Windows, Node.js 22. Branch `feature/deep-identity`. Synthetic, fictional data; no key, no network call to any model API, no price.

| Command | Observed result |
|---|---|
| `npx tsc --noEmit` and `npx eslint src tests` | Clean. |
| `npx vitest run` | 391 passed, 2 skipped (opt-in network tests). New: `identity.test.ts` 57 (validator per synthetic case, review and staleness, shape rules, aspiration never evidence, source hygiene, planner, rule candidates, confirmation mapping) and `identity-confirm.test.ts` 16 (route boundary, adapter, fallback). |
| `npx vite build` | Built. |
| `npx playwright test --config playwright.journal.config.ts` | 15 passed, including the new `y-identity.spec.ts` (question, original quote, correct-and-save, reject stores nothing, skip, no horizontal overflow at 390 px, keyboard order) and `z-data-reset.spec.ts`. |
| `npx playwright test` (foundation) | 7 passed. |

Mechanical result on five synthetic cases (A restaurant trainer to onboarding, B inventory and vendor orders to operations, C personal automation to process improvement, D thin profile, E keyword bait): every expected accept and reject matches, with the rejection codes asserted. Two items that a human must refuse (an invented tool name, a leadership claim from a shop job) pass mechanically and are asserted as such. Multilingual quotes (English, German, Korean) are preserved verbatim. This is a contract test, not a quality measurement: no claim is made about live semantic quality.

Not run: any live AI call, hosted Access, staging, human evaluation on real data, `npm run verify` locally (CI). The legacy journey in `journal.spec.ts` still passes unchanged, so the earlier interview path and the old answer-as-fact button remain available.

## Milestone 6C — Market Intelligence, 2026-12-09

Host: Windows, Node.js 22. Branch `feature/market-intelligence`. Fictional vacancies on example.org only; no key, no provider call, no network call to any model API.

| Command | Observed result |
|---|---|
| `npx tsc --noEmit`, `npx eslint .` | Clean. |
| `npx vitest run` | 439 passed, 2 skipped (opt-in network tests). New: `market.test.ts` 34, `market-ai.test.ts` 9, five stale-fence cases in `identity-confirm.test.ts`. |
| `npx vite build` | Built. |
| `npx playwright test --config playwright.journal.config.ts` | 17 passed, including the new `y-market.spec.ts` (small sample shows no count, five jobs show counts with the denominator, correction keeps the original quote, confirmed search terms only, an email term blocked, no discovery or AI request, no overflow at 390 px, keyboard order). |
| `npx playwright test` (foundation) | 7 passed. |

Covered by tests: German, English and Korean wording mapping to one key; credential, condition, negated, ambiguous and unmapped lines; custom labels; duplicate, dismissed, stale, missing and unidentified jobs; below and at the five-job threshold; kind separation; date range and source coverage; owner correction, ignore and kind change; contracts rejecting extra fields; search-plan bounds, blocking and confirmation; a foreign owner's job, invented lines, changed lines, instruction-like lines and stale bases for the disabled model path; no fetch in any market function.

One real regression was found and fixed in this change: the first layout put the market job list on the Growth page open by default, and the existing `growth.spec.ts` checkbox locator matched two elements. The section is now collapsed by default; the Growth test was not changed.

Mechanical, not semantic: the tests prove counting, exclusion, validation and blocking. They do not show that the rules understand real listings, and two documented limits (German compound tails, a word in another sense) are asserted as known behavior. Not run: any live AI call, any provider call, hosted Access, human evaluation on real data, `npm run verify` locally (CI).

## Milestone 6C persistence — issue #34, 2026-12-09

Commands run locally (synthetic data only): `npx tsc --noEmit` (clean); `npx eslint .` (clean); `npx vitest run` (471 passed, 2 skipped, 25 files run, 1 skipped; new `tests/unit/memory.test.ts` 31 tests covering atomic confirm+review, rejection persistence, changed evidence, reconsideration, aspiration/unknown, stale/foreign items, multi-owner isolation, cascade on fact and job removal, family save/replace/delete, duplicate names, invalid quotes/terms/samples, stale exclusion and revalidation, limits, transaction rollback, export/reset with the ledger untouched, migration from a populated 0008 database and a clean database, schema CHECKs); `npx vite build` (ok); `npx playwright test --config playwright.journal.config.ts` (18 passed incl. new `y-memory.spec.ts`: identity rejection and saved market family survive reload, reopen and delete); `npx playwright test` (7 passed). The backup test restores a real synthetic database with the new tables and an older-manifest restore. Existing tests were kept; fixtures that listed migrations gained 0009, the privacy/backup/identity expectations were updated for the new tables.

Not run: remote migration, deployment, live model or provider calls, real owner data. Remaining semantic-quality and legacy issue #1 real-owner gates are unchanged.

## PM review follow-up — issue #34 / PR #35, 2026-12-09

Local, synthetic data: `npx tsc --noEmit` clean; `npx eslint .` clean; `npx vitest run` 483 passed, 2 skipped (new `tests/unit/memory-followup.test.ts`, 12 tests: multi-fact chain through reload and export; evidence-set suppression; edited secondary fact; changed rule version; deletion of a secondary fact incl. JSON references; created fact survives; two-owner isolation and foreign fact; no invented evidence for legacy rows; upgrade from a populated 0009 database; review change while editor open; unrelated save keeps stale labels; edited stale label refused; revalidation after reload; foreign and stale revalidate command; sample eligibility independent); `npx vite build` ok; journal Playwright 18 passed (`y-memory.spec.ts` extended: custom label text restored and editable, second family does not overwrite the first, name editable, explicit reset, delete); foundation Playwright 7 passed. Existing tests kept; observation fixtures gained `reviewRevision`, explicit migration lists gained 0010.

Not run: remote migration, deployment, live or paid calls, real owner data.

## Milestone 6C integrity — issue #36, 2026-12-09

Local, synthetic data: `npx tsc --noEmit` clean; `npx eslint .` clean; `npx vitest run` 487 passed, 2 skipped (memory-followup now 16 tests: legacy incomplete rows, trusted filter, owner revalidation with foreign/duplicate/stale/clash/complete refusals and later cascade; exact-quote market revalidation, unknown/repeated items, bare re-pin refused, deliberate correction accepted, removed quote dropped); `npx vite build` ok; journal Playwright 19 passed (new: stale label survives a name edit, name edit counts as unsaved, exact-quote re-confirmation persists after reload, removing the open family warns); foundation Playwright 7 passed. Previously covered in PR #37: multi-fact chain, evidence-set suppression, secondary edit/delete, version change, two owners, upgrade from populated 0009, export/reset/backup restore.

Not run: remote migration, deployment, live or paid calls, real owner data.

## Milestone 6D — issue #39, 2026-12-09

Local, synthetic data: `npx tsc --noEmit` clean; `npx eslint .` clean; `npx vitest run` 532 passed, 2 skipped (new `tests/unit/connections.test.ts` 35 tests: restaurant training→onboarding, vendor orders→operations, personal automation→process improvement as transferable; unknown not gap; adjacent weak; owner gap kept; unreviewed mandatory tool line not direct, direct after owner "met"; skipped credential/condition/negated/ambiguous/unmapped lines; preferences and explore entries not evidence; stale/unreviewed/dismissed jobs not connected; owner labels, ignored and stale/unconfirmed labels; chain verified/unverified/none and forged chain; stale basis keeping text; foreign, altered and duplicate references; unsafe and fabricated text; family targets and untrusted observations; two owners; forward bands and hypotheses; backward small sample, counts at five, duplicates, stale label, gap vs unknown; session review and edited text re-validation; contract limits. New `connection-ai.test.ts` 10 tests: hard-disabled path with no fetch, request body, input filtering, answer validation, pinned-basis staleness, mandatory/gap/strength rules, fabricated claims, mechanical-only caveat); `npx vite build` ok; journal Playwright 21 passed (new `y-connections.spec.ts` 2 tests); foundation Playwright 7 passed.

Mechanical checks only: no live model, no semantic-quality claim.

Not run: remote migration, deployment, live or paid calls, real owner data.

## Milestone 6D persistence — issue #41, 2026-12-09

Local, synthetic, Linux: `npm run typecheck` clean; `npm run lint` clean; `npx vitest run` 581 passed / 2 skipped; `npm run db:migrate:local` ok through 0011; `npm run build` ok; Playwright `playwright.config.ts` 7 passed and `playwright.journal.config.ts` 22 passed (pre-installed Chromium through a temporary config, not committed). Windows/Ubuntu CI not yet run.

## Milestone 6E — S4 growth plan, issue #43, 2026-12-09

Local, synthetic, Linux. New: `tests/unit/growth-plan.test.ts` (priority tiers, gap vs unknown, credential/condition/language kinds, small and duplicate samples, stale and rejected connections, capacity and effort sums, owner override, resources, staleness against an accepted snapshot, foreign job ids, apply-while-learning) and a family-target deduplication regression in `tests/unit/connections-integrity.test.ts` (failed before the fix with `ok`, passes after). `tests/journey/y-growth-plan.spec.ts`: gap-before-unknown, editable estimate, capacity, invalid and valid resource link, no server write from the UI, session-only reload, keyboard order, 375px overflow. Commands and totals are in PROGRESS.md. Not covered: durable plan (not built), live semantic quality, real-owner usefulness.

## Milestone 6F — S5 CV Studio, issue #45, 2026-12-09

Local, synthetic, Linux. New: `tests/unit/cv.test.ts` (29: entry validation and date precision, generic and tailored CV, exact titles, employers and dates, German and English headings with no scope change, owner edits and review readiness, invented number, seniority and credential refusal, cover letter from stored records, staleness, export gate, plain text order) and `tests/unit/cv-memory.test.ts` (19: save, edit, delete, header uniqueness, foreign and unconfirmed facts, append and conflict, database-level append-only, re-validation on write, reviewed gate, cascades, tenant isolation, export and reset, populated 0011 upgrade, CHECKs). `tests/support/seed.ts` and `backup-restore.test.ts` now include the new tables in the real synthetic restore. `tests/journey/y-cv-studio.spec.ts` (3): keyboard master record form, tailored German CV, why panel with the exact requirement, unverified edit and invented number block review, versions, placeholder acknowledgement, clean output, **Chromium-generated PDF read back with pdf.js** (one page, selectable text, reading order, one column, no UI or provenance text), stale versions after a master edit, cover letter, 375px overflow, only the app host contacted. A real behaviour found by the journey and fixed: a changed master field was reported `invalid`; it is now `stale` with the structural reason added. Not covered: fluent translation, semantic generation, durable S4 plan, real-owner usefulness.

## Milestone 6G — S6.1 application materials, issue #47, 2026-12-09

Local, synthetic, Linux. New: `tests/unit/materials.test.ts` (30: German and English builds with exact role and company, quoted confirmed facts and exact requirement references, missing name, transition and recipient as placeholders, no reason built from objective, interest or nationality facts, an email that never claims an attachment, validator rejections for changed company or role, foreign application, requirement, entry reference, sender, fact text, foreign fact, instruction text and template drift, invalid e-mail and contact-like name, review blocked for unverified edits and unsupported numbers, titles and credentials, append-only versions with fact links and untouched CV, letter, draft and profile revisions, seq fence and mismatched commands, stale after a header change with text kept, version removal when a cited fact is deleted, cascade on application removal and refusal of a foreign owner's application, attachment checklist statuses and refusals, export, reset and owner isolation, populated 0012 to 0013 upgrade, CHECK and composite-key enforcement, disabled proposal contract with fixture rejections and no network call). Also `cv-memory.test.ts` (+1: the S5 positive connection-ranking case) and the updated migration lists, backup relationship counts and seed. `tests/journey/y-application-materials.spec.ts` (3: email build, placeholders, blocked unsupported number, owner-typed recipient, attachment checklist, review, clean copy, `.txt` download and print target; optional motivation letter built only on request and stale after a header change, keyboard build; 375 px without horizontal overflow).

Commands and results: `npm run typecheck` clean; `npm run lint` clean; `npx vitest run` 34 files passed, 685 tests passed, 2 skipped; `npm run db:migrate:local` applies `0013_application_materials.sql`; `npm run build` ok; Playwright foundation 7 passed and journal 30 passed (pre-installed Chromium via a temporary, uncommitted config because the pinned browser build is absent here). Windows and Ubuntu CI are read on the PR. Not run: a live model or provider (none exists for this slice), real owner data, a remote migration.

## Milestone 6H — S6.2 profile and portfolio, issue #49, 2026-12-09

Local, synthetic, Linux. New: `tests/unit/profiles.test.ts` (25: German and English LinkedIn and Xing builds with exact master fields and no e-mail or phone, headline and about as placeholders, aspirations kept apart and refused among experience lines, family ordering with the concept-overlap reason, forged hypotheses and unknown families refused, changed titles, header, fact text, templates and instruction text refused, review blocked for unverified edits and unsupported numbers, titles and credentials in headline, about and experience lines, identifier warning, portfolio case from a project with exact title, verbatim evidence and placeholders, subject and evidence validation, https-only link, relatedness with and without overlap, append-only versions with fact links and untouched CV, material, application and profile revision, seq fence, unready review refused, general and family scopes separate and stale after master and family changes, version removal on fact deletion, export, reset and owner isolation, populated 0013 to 0014 upgrade, CHECK and key enforcement, disabled proposal contract with fixture rejections and no network call). Updated: migration lists, backup relationship counts, seed, shared proposal checks. `tests/journey/y-professional-profile.spec.ts` (3: LinkedIn build, goals apart, blocked invented number, review, clean copy, download and print target; case study with https-only link, private evidence kept out of the copy and stale after a master change, keyboard build; 375 px without horizontal overflow).

Commands and results: `npm run typecheck` clean; `npm run lint` clean; `npx vitest run` 35 files passed, 710 tests passed, 2 skipped; `npm run db:migrate:local` applies `0014_professional_profile.sql`; `npm run build` ok; Playwright foundation 7 passed and journal 33 passed (pre-installed Chromium via a temporary, uncommitted config). Windows and Ubuntu CI are read on the PR. Not run: a live model, a platform, real owner data, a remote migration.

## Milestone 6I — S6.3 interview intelligence, issue #51, 2026-12-09

Local, synthetic, Linux. New: `tests/unit/interview.test.ts` (25: bounded deterministic plan with stable ids, German and English questions embedding the original quote, gap and unknown kept apart, ordering and common-versus-requirement marking, generic employer questions with no company fact, heuristic difficulty, gap next-step placeholder, job conditions apart, hypotheses not proof; verbatim confirmed evidence, unknown application, job, question and changed requirement refused, altered fact and template refused, instruction-like text, foreign and unconfirmed facts refused, review blocked for unverified edits and unsupported numbers, titles and credentials, checklist without score or probability, missing result and hypothesis outcomes, clean notes without evidence; append-only versions with fact links, stale and forged writes refused, other-owner application refused, stale after a profile change, removal with a deleted fact and with the application, export, reset and isolation; populated 0014 to 0015 upgrade, CHECK and key enforcement; disabled proposal contract with adversarial fixtures). Updated: migration lists, backup relationship counts, seed, older upgrade tests. `tests/journey/y-interview-intelligence.spec.ts` (2: one-question practice with unknown versus gap, outline, blocked invented number, review, checklist, clean copy and download without evidence, local-only requests; revisit list, stale after a profile change, 375 px without horizontal overflow).

Commands and results: `npm run typecheck` clean; `npm run lint` clean; `npx vitest run` 36 files passed, 735 tests passed, 2 skipped; `npm run build` ok; Playwright foundation 7 passed and journal 35 passed (pre-installed Chromium via a temporary, uncommitted config). Windows and Ubuntu CI are read on the PR. Not run: a live model, a microphone, real owner data, a remote migration.

Follow-up on PR #52 (PM review, evidence integrity): +4 unit tests (no borrowing of "5 years", a credential or a title from the vacancy, selected-evidence-only sources, target naming in motivation, aspiration facts refused as evidence, unstated-result label in notes). `npx vitest run` 739 passed, 2 skipped; lint, typecheck and the interview Playwright spec pass. CI is read on the PR.

## Milestone 6J — S6.4 application communication, issue #53, 2026-12-09

Local, synthetic, Linux. New: `tests/unit/communication.test.ts` (27: German and English follow-up with the recorded date and exact company and role, an unapplied draft with no date and a NOT_APPLIED blocker, owner-stated dates never in the future, a forged record date refused, an already received reply noted but never invented; an "interview" status not treated as attended or dated, planned versus attended, thank-you and status inquiry sharing the contract, generic greeting unless the owner typed a name, recipient input rejected for contact, instruction-like, multi-line or bad e-mail text; unverified edits and a missing sender kept visible, personal claims unable to borrow "5 years", a credential or a title from the vacancy, unselected facts no source, company and role naming allowed, invented promises, decisions, deadlines, pressure and attachment or sent claims flagged also in conversation notes, conversation-note numbers not personal claims, forged, foreign, unconfirmed and aspiration evidence and altered templates refused; suggested follow-up date from a known date and interval only; clean text without evidence or provenance; append-only versions with fact links and no change to applications, facts, jobs or materials, kinds kept apart, stale, forged, unready and cross-owner writes refused, stale after an application change, removal with a deleted fact and with the application, export, reset and isolation; populated 0015 to 0016 upgrade, CHECK and key enforcement; disabled proposal contract with adversarial fixtures). Updated: migration lists, backup relationship counts, seed, older upgrade tests. `tests/journey/y-application-communication.spec.ts` (3: follow-up with the recorded date, blocked invented promise, review, suggestion, clean copy and download, local-only requests and unchanged application; unsent application and "interview" status not treated as applied or attended with owner-stated attendance and placeholder acknowledgement; 375 px without horizontal overflow).

Commands and results: `npm run typecheck` clean; `npm run lint` clean; `npx vitest run` 37 files passed, 766 tests passed, 2 skipped; `npm run build` ok; Playwright foundation 7 passed and journal 38 passed (pre-installed Chromium via a temporary, uncommitted config). Windows and Ubuntu CI are read on the PR. Not run: a live model, a mail or calendar system, real owner data, a remote migration.

## Milestone 6K — S7 Career Atlas, issue #55, 2026-12-09

Local, synthetic, Linux. New: `tests/unit/atlas.test.ts` (17: empty model, nodes only from records, gap versus unknown, aspirations excluded, stable ids and order, next step only where a real action exists, visual flag false, hypothesis versus owner-reviewed with forward and backward walks, stale and rejected links in history and not re-offered, application preparation, owner isolation, family sample five versus four versus dismissed, role potential as hypothesis, filters with hidden counts, truncation counts, purity: no write, fetch or mutation). `tests/journey/y-career-atlas.spec.ts` (3: text-first exploration with gap and unknown apart, keyboard focus into the detail panel, hypothesis toggle, search with hidden count and empty message, navigation to 공고 연구 without a write, only local requests; visual layer off for real data and a labelled synthetic prototype with keyboard-reachable nodes, reduced motion, desktop and mobile screenshots in `docs/atlas-prototype/`; 375 px without horizontal overflow).

Commands and results: `npm run typecheck` clean; `npm run lint` clean; `npx vitest run` 38 files passed, 783 tests passed, 2 skipped; `npm run build` ok; Playwright foundation 7 passed and journal 41 passed (pre-installed Chromium via a temporary, uncommitted config). Two journey assertions first failed because other specs leave data in the shared database; they now select their own items by name. Windows and Ubuntu CI are read on the PR. Not run: a live model, real owner data, a remote migration, an owner visual review.

## D1 design and UX sprint, issue #57, 2026-12-10

Local, synthetic, Linux. New: `tests/journey/y-design-shell.spec.ts` (4: grouped navigation reaches all 11 pages by click and keyboard; first-use view with a real next step and three-step list with the browser-side state emptied, no database change; next step follows owner records; no horizontal overflow at 375, 390 and 1024 on every page, reserved status line, reduced-motion transitions) and `tests/capture/design-audit.spec.ts` (capture script, not part of CI).

Commands and results: `npm run typecheck` clean; `npm run lint` clean; `npx vitest run` 38 files, 783 passed, 2 skipped; `npm run build` ok; Playwright foundation 7 and journal 45 passed (pre-installed Chromium via a temporary, uncommitted config), including the existing contrast audit. Windows and Ubuntu CI are read on the PR. Not run: screen reader, 200% zoom, high-contrast mode, real device, live model, real data.

## D1 design revision (PR #58), 2026-12-10

Local, synthetic, Linux. `y-design-shell.spec.ts` rewritten (7: rail by keyboard, mobile bar and sub-menu, first-screen primary action at 375×812, next step follows records with one CTA, no overflow at 375/390/640/768/1024/1440 on every page, reserved status and reduced motion, retryable error). `tests/support/nav.ts` opens a page through either layout; journeys and capture specs use it. The contrast hover assertion now accepts a light hover fill (the old rule demanded a transparent one); the checkbox colour changed to the new forest token.

Commands and results: `npm run typecheck` clean; `npm run lint` clean; `npx vitest run` 38 files, 783 passed, 2 skipped; `npm run build` ok; `npx playwright test` 7 passed; `playwright test --config playwright.journal.config.ts` 48 passed (one earlier run showed a 60 s timeout in `scheduled-briefing` while two Playwright runs overlapped; it passed alone and in the full rerun). Browser: pre-installed Chromium through a temporary `PLAYWRIGHT_BROWSERS_PATH` symlink, not committed. Screenshot capture: `design-revision` 2 passed. Not run: GitHub Actions, Windows.

## PR #58 CI regression: diagnosis and fix, 2026-12-10

Failing runs: GitHub Actions 48534483562 and 48534471567 on commit 0c577a9. Ubuntu: foundation 7 passed, journal 43 passed, 5 failed. Windows jobs were cancelled by the Ubuntu failure and had not failed on their own.

| Test | Symptom | Cause |
|---|---|---|
| `y-cv-studio.spec.ts:140` (ATS PDF) | `indexOf('Profil')` was -1 | **Root cause.** The revision gave `h2`/`h3` their own `font-family` (`--sans` = `system-ui`). `.print-doc` used to pass Arial down to its headings. On the Ubuntu runner `system-ui` resolves to a font with an "fi" ligature, and Chromium wrote "Profil" into the PDF as three text runs ("Pro", "fi", "l"). The full text, the order and the layout were otherwise intact; the print CSS, display, position and overflow of the new shell were not at fault (the PDF still had one page and one column). |
| `y-cv-studio.spec.ts:201` (cover letter) | placeholder `[Name ergänzen]` expected, `Mira Beispiel` found | **Cascade.** The first test aborted before its cleanup, so its master-record header stayed in the shared database. |
| `y-professional-profile.spec.ts` (3 tests) | HTTP 409 in `setup` | **Cascade.** The same left-over header: saving a second header returns `HEADER_EXISTS` (409, `src/worker/cv.ts`). The 409 is the intended answer, so it was not retried or accepted. |

Reproduction (local, Linux, synthetic): with `system-ui` replaced by DejaVu Sans, the unfixed stylesheet produced exactly the same five failures; the PDF text for the heading was "Pro|fi|l". With the fix and the same font, all six tests of both specs passed.

Fix, with no assertion weakened or removed:
1. `src/web/styles.css`: print headings and text keep the document font (Arial) and `font-variant-ligatures: none` / `font-feature-settings: 'liga' 0, 'clig' 0` in print, so ATS text stays contiguous and in reading order. The on-screen document also has ligatures off. The private-UI exclusion check still runs on the same PDF.
2. `y-cv-studio.spec.ts` and `y-professional-profile.spec.ts`: an `afterEach` removes the synthetic master entries (and the CV spec's applications and facts) so one failing test can no longer hide the real failure behind HEADER_EXISTS. The 409 expectation in `send` is unchanged.

Commands and results after the fix (local, Linux, pre-installed Chromium through a temporary, uncommitted config): `npm run typecheck` clean; `npx eslint src tests scripts` clean; `npx vitest run` 38 files, 783 passed, 2 skipped; `npm run build` ok; Playwright foundation 7 passed; journal 48 passed (including `y-cv-studio` and `y-professional-profile` alone and in the full run). Not run locally: Windows. GitHub Actions on the new head is read on the PR.

## D1.2 design lab v2 (issue #59)

New `tests/e2e/design-lab-v2.spec.ts` (29 tests, file:// pages, no network, no server): AA text contrast on the three screens (the gradient hero is audited on its darkest text-bearing stop, with explicit white-on-stop ratios 7.43 and 5.89 and state-mark ratios ≥3:1), no horizontal overflow at 375/390/768/1024/1440 px in rich and empty data, keyboard selection and arrow navigation, Escape with focus restoration, status filters, list alternative, explicit hypothesis confirmation that flows into Today and Studio, learning progress, live A4 update, suggestion confirmation, mobile tab edit preservation, no "C1" in the CV, reduced motion, 180–240 ms timing.

Commands (local Linux, Chromium via a temporary uncommitted config because the default browser build differs): `npm run typecheck`, `npm run lint`, `npx vitest run` (783 passed, 2 skipped), `npm run build`, `npm run db:migrate:local`, Playwright foundation + v2 (36 passed) and journal (48 passed). Two real defects found by these tests and fixed: the A4 preview used an `h1` (duplicate page heading) and the translucent next-action panel was not measurable by the contrast audit and was made solid. Not run: Windows, CI for this commit, screen readers, devices, zoom, motion video.

## D2.1 Explore workspace and Career Atlas (issue #61), 2026-12-10, local Linux, synthetic

Commands (Playwright used the pre-installed Chromium through temporary, uncommitted configs that only set `executablePath`): `npm run typecheck` clean; `npx eslint .` clean; `npx vitest run` 783 passed, 2 skipped; `npm run build` ok; foundation e2e (`playwright test`) 37 passed; journey e2e (`playwright test --config playwright.journal.config.ts`) 52 passed (48 existing plus `y-explore-workspace.spec.ts` x3 and one new Atlas test); capture `explore-d2.spec.ts` 1 passed (15 screenshots, no horizontal overflow at 1440 and 390).

New coverage: desktop split view with add, select, exact requirement quote, one next action, unsaved-edit flag and confirm/keep/discard, save with owner evidence, no duplicate record, round trip to 성장 탐색 and 커리어 지도 with the selection kept; mobile 375 pane switching, back button, no overflow in each pane; stale server revision reported with nothing overwritten; Atlas Escape and back-button focus return, filter reset, text legend, no real-data graph, read-only. Existing specs unchanged except that three open the add pane via `showJobForm` first (small screens show one pane at a time).

Not run or not verified: GitHub Actions on the new head (Windows and Ubuntu), real devices, screen readers, zoom beyond the existing 640 px equivalent, owner visual approval. Spec uses random synthetic titles because the workspace has no job removal command; test databases are temporary.

## D2.2 Application Studio (issue #62), 2026-12-10, local Linux, synthetic

Commands (Playwright used the pre-installed Chromium through temporary, uncommitted configs that only set `executablePath`): `npm run typecheck` clean; `npx eslint .` clean; `npx vitest run` 783 passed, 2 skipped; `npm run build` ok; foundation e2e (`playwright test`) 37 passed; journey e2e (`playwright test --config playwright.journal.config.ts`) 56 passed (52 existing plus `y-application-studio.spec.ts` x4); capture `studio-d2.spec.ts` 1 passed (22 screenshots, no horizontal overflow at 1440 and 390). The existing CV, ATS print, pdf.js reading-order, materials, profile, interview and communication specs pass unchanged in their assertions.

New coverage: picker of five studios with typed text kept across switches and nothing saved; CV build then live edit-to-preview sync without saving; status chip states; unsaved confirm on language change (keep editing and discard paths) and silent switch after saving; preview text equal to the printable `.print-doc` text, no provenance marks, preview never inside `.print-doc`; context view with the exact stored requirement and 아직 모름; mobile 390 views (edit, preview, context) over one draft, long German compound wrapping, fit versus 100% scroll inside the frame, no page overflow; stale server revision reported with no version written; keyboard (Enter and Space on the picker) and reduced motion (0 s transitions).

Test adaptations (no assertion weakened): specs for the non-CV studios select their studio first (`showStudio`); the CV spec opens the master disclosure and the context view before reading them. Specs use random synthetic titles because there is no vacancy removal command, and clean up their applications, facts and master entries in `afterEach`.

Not run or not verified: GitHub Actions on the new head (Windows and Ubuntu), real devices, screen readers, zoom beyond the existing 640 px equivalent, owner visual approval, contrast audit of the new studio screens beyond the existing journey contrast spec.
