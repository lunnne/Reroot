# Project progress

## Milestone 0 — local foundation

The React workspace, Worker API, Access JWT verification and D1 membership migration are implemented. Windows verification covers the Worker build, strict types, lint, local migration, eight JWT tests and seven built-preview tests. See [the test report](docs/TEST_REPORT.md) for run details and [the roadmap](docs/ROADMAP.md) for exit criteria.

The private GitHub repository now hosts the milestone baseline. Desktop, Cloud and GitHub Actions use `npm run verify`. The first Ubuntu runner exposed a missing type-output directory on clean checkouts. The typecheck command now creates that directory. Consult [Verify runs](https://github.com/lunnne/Reroot/actions/workflows/ci.yml) for the result on each commit. A Codex Cloud task run is still pending.

## Milestone 1 — private local journal

Implemented confirmed evidence, local text/PDF import, resumable interviews, grounded interpretations, preliminary career directions, Arbeitnow discovery, private job reviews and guarded optional model calls. The browser journey saves an evidence-linked review, reopens it after reload and dismisses it. [Milestone 1 report](MILESTONE_1_REPORT.md)

The free live feed returned actual German-market listings. End-to-end acceptance with a live listing and representative career evidence is still open. Paid recommendation quality, actual provider billing, remote Access and this revision in Codex Cloud require separate verification. Next, evaluate recommendations against a small owner-reviewed set of real German and English descriptions before expanding search or application features.

## Milestone 2A — Arbeitnow search coverage (branch `feature/arbeitnow-search-coverage`, issue #2)

Discovery now searches up to 3 pages in sequence (selectable 1–3) with deadline, byte and record caps, validated next links, cross-page deduplication and deterministic relevance ranking. The response and Korean UI report pages searched, records scanned, duplicates removed, matched and returned counts, and why the search stopped. They distinguish no matches in the scanned pages from no vacancies in Germany. Later-page failures keep earlier results and show partial coverage. Details are in [DECISIONS.md](DECISIONS.md) and [the test report](docs/TEST_REPORT.md).

Verified: typecheck, eslint and 49 unit tests, including 29 new synthetic-stub tests. Not verified: a live Arbeitnow call, Playwright, build and `npm run verify` (CI on push), browser view of the new UI. Issue #1 stays open. Limitations: AND-only substring matching, no synonyms, a 300-record window of the newest listings, and the free API's non-commercial terms. Next step: owner review of this branch, then the owner-reviewed evaluation set from issue #1.

## Milestone 2B — optional Adzuna Germany provider (branch `feature/adzuna-discovery`, issue #4)

The job search has a provider selector. Arbeitnow stays the default. Adzuna is disabled until `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` exist on the server. A selected Adzuna search makes one bounded request (up to 25 snippet results) and shows the required Adzuna attribution, collection time, returned and reported counts and limitations. Fixed an Arbeitnow regression: a real 300-row first page is no longer rejected, and the 300-record cap now truncates safely. See [DECISIONS.md](DECISIONS.md) for the checked terms and [the README](README.md#optional-adzuna-germany-provider) for safe setup.

Verified: typecheck, eslint and 77 unit tests offline. Not verified: a live Adzuna or Arbeitnow call, Playwright, build and `npm run verify` (CI), the UI in a browser. Issue #1 stays open. Limitations: free tier is for evaluation and its quota is unknown, commercial use needs Adzuna's agreement, results are snippets, `where` is a radius search around a place, and there is no cross-provider ranking. Next step: owner reviews the PR, optionally supplies authorized credentials for one bounded live check, then the unified ranking task.

## Milestone 2C — unified job discovery (branch `feature/unified-job-discovery`, issue #6)

The job search has a "설정된 모든 출처" option. It runs one bounded search per configured provider (Arbeitnow up to 3 pages and 300 records, Adzuna 1 page), shows each provider's status (ok, partial, empty, failed, disabled), coverage, collection time and required attribution, and keeps results in separate provider groups in each provider's own order. It does not interleave or re-rank across providers because neither provider's terms clearly permit it. See [DECISIONS.md](DECISIONS.md) for the terms findings. Duplicates merge only on an exact safe vacancy URL and keep every attribution. The Arbeitnow URL key was tightened to preserve case, www, ports and unknown parameters. Single-provider requests and manual job entry are unchanged.

Verified offline: typecheck, eslint and 91 unit tests. Not verified: live provider calls, Playwright, build and `npm run verify` (CI), and the UI in a browser. Issue #1 stays open. Limitations: location semantics differ (Arbeitnow substring, Adzuna radius), Adzuna gives snippets, the Arbeitnow window is the newest 300 records, and no cross-provider ranking exists. Next step: owner reviews the PR, then the owner-reviewed relevance and evidence evaluation with a personalized shortlist. A merged ranking would first need written confirmation of the terms.

## Milestone 2D — evidence-based personal shortlist (branch `feature/personal-shortlist`, issue #8)

A pure `assessment-v1` (src/shared/assessment.ts) now drives the review's recommendation text and a new "내 후보 목록" section. The section shows up to five owner-recorded, reviewed jobs whose mandatory requirements and must-have conditions all have confirmed evidence, with requirement quotes, linked evidence excerpts, source link, reasons, limitations and one next action. Jobs with a known mandatory gap or condition conflict, unknown or unclassified items, a stale profile or no review are listed separately and never as eligible. Dismissed jobs are hidden. Search results are not used, and discovery ordering is unchanged. No migration, no AI call, nothing persisted.

Verified: typecheck, eslint, 119 unit tests including 14 synthetic evaluation cases, and the journal Playwright journey (2 passed). Not verified: real-owner evaluation ([protocol](docs/OWNER_EVALUATION.md)), live AI, `npm run verify` (CI). Issue #1 stays open. Limitations: keyword-based evidence suggestions remain suggestions, the list depends on the owner's own review, and the source of every snapshot is unverified. Next recommended task: run the owner protocol on 5–10 real listings, then a minimal application tracker or evidence-backed drafts, or fix the gaps the evaluation finds.

## Milestone 2E — private application tracker (branch `feature/application-tracker`, issue #10)

The owner can create one application record from any recorded job (from the shortlist or the job review), then track it on the new "지원 관리" page: owner-reported status, optional application and due dates (Berlin calendar dates), next action and notes, status filters with counts, warnings for an unverified vacancy, a stale review or missing evidence, and a confirmed delete that removes only the tracker row. Data is in the new `applications` table (migration 0004) with an owner-scoped composite foreign key, one record per job, and revision-checked atomic writes. The app sends nothing to employers and has no AI or provider calls here. See [DECISIONS.md](DECISIONS.md) and [DATA_SCHEMA.md](docs/DATA_SCHEMA.md).

Verified: typecheck, eslint, 131 unit tests, and the three local Playwright journeys. Not verified: `npm run verify` (CI), real owner use, live AI. Issue #1 stays open. Limitations: no status history, no reminders or notifications, no calendar export, and a record cannot move to another job. Next task: evidence-backed application preparation and drafts using only confirmed facts and explicit owner approval, then Growth Navigation.

## Handoff to Codex Cloud (issue #10, PR #11)

State: branch `feature/application-tracker`, PR #11 open for owner review, not merged, nothing deployed. Issue #1 remains open. Do not start another issue from this branch.

Actual local results on Windows (2026-12-07): `npm run typecheck` exit 0. `npx eslint src tests` clean. `npx vitest run tests/unit` 131 passed, 2 skipped. After `npm run build`, `REROOT_TEST_PORT=4290 npx playwright test --config playwright.journal.config.ts` passed 3 of 3. Not run locally: `npm run verify` as a whole and the foundation Playwright suite. GitHub Actions on PR #11 (commit before this handoff note) ran `verify` on ubuntu-latest and windows-latest for the push and the pull request event: all 4 jobs passed (runs 47864535994 and 47864556402). That is the first Ubuntu result for the tracker. This documentation-only handoff commit triggers another run that was not read.

Run in Codex Cloud: set the setup command to `bash scripts/setup-cloud.sh`, then run `npm run verify` from the repository root with empty Access settings and no provider credentials. The new migration `0004_applications.sql` is applied by the verify step's `db:migrate:local`. Use `REROOT_TEST_PORT` if port 4175 or 4176 is occupied. No Codex Cloud task has been run against this revision.

Remaining blockers and unverified items:
- Owner acceptance of issue #1: a real vacancy with real career evidence, and the real-owner evaluation in [docs/OWNER_EVALUATION.md](docs/OWNER_EVALUATION.md). This needs the owner's own inputs, which stay in the ignored `private/` folder.
- Live provider checks: Arbeitnow's current first-page shape and Adzuna with authorized credentials (`ADZUNA_APP_ID`, `ADZUNA_APP_KEY`). Neither has been called live. Adzuna's terms require a licence for commercial use.
- Paid AI quality and billing, remote Cloudflare Access, private staging and D1 behaviour of the new composite foreign key on a real D1 database.
- A visual review of the shortlist and tracker screens at 360, 768 and 1440 px.

Next recommended task, only after the owner reviews and merges this PR: evidence-backed application drafts using confirmed facts and explicit owner approval, then Growth Navigation.

## Milestone 2F — evidence-backed application preparation (issue #12)

PR #11 is merged. This work started from the latest remote main, `9bb29d53bdcced39982ee9e154791a29524a55ec`, which includes the handoff baseline `f7fa2c5`.

The application tracker opens a private preparation view with exact requirements, confirmed evidence, partial examples, gaps and unknowns. The owner selects evidence for offline German or English CV and cover-letter scaffolds, edits the original text, and uses a personal checklist before marking a draft reviewed. Migration 0005 persists drafts and their freshness metadata. Changes to a profile or job review invalidate the saved review and keep the text. Plain-text copy and download run locally.

Codex Cloud verified the local D1 migration, build, targeted tests and application, journal and draft browser journeys. The Cloud setup script installed packages, then stopped because system dependency installation required root. Installing the Playwright browser in a writable task directory allowed the checks to run. [Exact commands and results](docs/TEST_REPORT.md#milestone-2f--application-preparation-and-drafts)

Issue #1 remains open for real-owner evaluation, live AI quality and billing, and real-vacancy acceptance. No provider calls or external sends were used for preparation. The next development task is Growth Navigation from reviewed skill gaps.

## Milestone 3A — Growth Navigation (issue #14)

PR #13 merged into `main` at `661bf303e16425ca31e53a9af6c3a26ec1374d0d`. Windows and Ubuntu passed on the merged commit before the Growth Navigation work began. [Merged-main verification](https://github.com/lunnne/Reroot/actions/runs/48142723148)

The owner can select relevant private job reviews, correct the skill attached to a quote, see distinct linked-job counts and compare mandatory, preferred, gap, partial, supported and unverified items. Frequency contributes to priority from five distinct reviewed links. Work conditions and formal eligibility stay in verification. Migration 0006 stores the sample choices and learning tasks. The owner can accept, edit, reject, complete or delete tasks and separately confirm actual evidence in the profile.

Codex Cloud verified local D1 migration 0006, typecheck, lint, build, 67 targeted tests and three browser journeys. [Exact commands and results](docs/TEST_REPORT.md#milestone-3a--growth-navigation)

This slice uses five skill labels and job-linked exercises. Unidentified vacancies can contribute individual examples. Interest markers apply to the current session, and issue #1 remains open for real-owner evaluation and live provider or AI checks. The next development task is a bounded scheduled and manual briefing.

## Milestone 3B.1 — manual career briefing (issue #16)

PR #15 merged into `main` at `ccc9d3be37c0d302c5446895b7e5c29237b8a827`. The branch started after both platforms passed on that commit. [Merged-main verification](https://github.com/lunnne/Reroot/actions/runs/48146756280)

The owner can start, resume, reopen or delete manual briefings based on existing private records. The briefing includes the reviewed shortlist, blockers, owner-recorded application timing and accepted learning tasks. Migration 0007 adds owner-scoped runs, fenced D1 checkpoints and the archive. Changed inputs stop a pending run or label a completed result stale. A failed run preserves the previous completed archive.

Cloud verification used the default D1 runner and the isolated Wrangler/Vite local Workflow binding. Typecheck, lint, local migration, build, 42 targeted tests and all four browser executions passed. [Exact commands and results](docs/TEST_REPORT.md#milestone-3b1--manual-career-briefing)

There are no provider, paid AI or notification calls. Scheduled execution and hosted Workflow verification stay outside this milestone. Issue #1 remains open for real-owner and live acceptance. Next is an opt-in Berlin-local schedule and bounded discovery integration, subject to provider permissions.

## Milestone 3B.2 — Berlin-local scheduled briefing (issue #18)

PR #17 merged into `main` at `a5eab1e737edae8c7f7680d62504e868f29bd603`. The branch started after that merged commit passed both platforms. [Merged-main verification](https://github.com/lunnne/Reroot/actions/runs/48151516244)

Migration 0008 adds owner-scoped schedule preferences and one reserved briefing run per Berlin calendar day. Owners can opt in, set the wall-clock time, separately confirm bounded search terms and run a loopback simulation. The runner shares the manual active-run lease, recovers same-day expired leases and skips missed days. Schedule edits and opt-out fence unfinished work. Completed archives stay available.

Both official provider policies were reviewed. Neither review established permission for the scheduled polling and persistence proposed here. Scheduled discovery records configured, unconfigured and permission-blocked states with no live request. Offline injected cases verify partial results and timeouts. [Provider review and schedule rules](docs/ARCHITECTURE.md#milestone-3b2-local-scheduling)

Codex Cloud verified the local migration, typecheck, lint, build, 53 targeted tests and five browser executions. [Exact commands and results](docs/TEST_REPORT.md#milestone-3b2--berlin-local-scheduling)

No production cron, provider calls, paid AI or external sends were used. Issue #1 remains open. Next is Milestone 4A editorial and mobile refinement with the owner's workflow review.

## Milestone 4A — Editorial experience and responsive usability (issue #20)

Branch `feature/editorial-experience` from main `a188551` (PR #19 merged; Verify run 48155915980 passed on that commit). No data, schema, provider, scheduling or permission behavior changed; no migration was added.

Implemented: a new default landing page "오늘의 브리핑" (`src/web/Daily.tsx`) built only from existing owner records and the existing `/briefing` read. It shows the Berlin date, latest briefing with stale or current wording, latest run status, schedule on or off, local-simulation mode, the top three evidence-checked shortlist entries, pending application actions with overdue wording, accepted learning tasks and a limitations note. Distinct empty states: no records, no briefing, no shortlist, status load failure. Generating a briefing opens the existing briefing page; every previous screen remains in the navigation. The stylesheet now uses the DESIGN_SPEC tokens (paper, ink, forest, moss, clay and text-safe variants), system serif and Korean fonts only, a skip link, visible focus, 44 px controls, Korean word-keeping wrap and reduced-motion support.

Local results (Windows, 2026-12-08): typecheck exit 0; eslint clean; `npx vitest run` 169 passed, 2 skipped; after `npm run build`, `REROOT_TEST_PORT=4290` journal Playwright 10 of 10 passed (including three new editorial tests) and foundation Playwright 7 of 7 passed. Existing journeys cv and journal gained one navigation click because the landing page changed; no assertion was weakened. Full `npm run verify` is delegated to CI.

Visually inspected (screenshots from the real build, not committed): Daily empty at 390 px, Daily with records at 360, 768 and 1440 px including a 100-character German title and long Korean text, and the job research screen at 360 px. Captured but not individually opened: 360 and 1440 px for applications, growth and briefing, and Daily empty at 360, 768 and 1440 px. Limits: owner visual signoff is still required; contrast was chosen from the token table, not measured with a tool; the job research screen at 360 px keeps a long single column and was not redesigned; no Atlas graph. Capture command: `REROOT_TEST_PORT=4290 npx playwright test --config playwright.journal.config.ts editorial`, files in `test-results/`.

Issue #1 stays open. Next: owner visual review, then real-use evaluation before any Career Atlas work.

## Milestone 4B — Owner walkthrough, visual verification and evaluation readiness (issue #22)

Branch `feature/owner-walkthrough` from main `c4a15e9`. Merged-main Verify (run 48169697833) passed on Ubuntu and Windows before the work began. No product feature, schema, provider, scheduling or permission change; no migration; no paid or live call.

Done: (1) `npm run capture:screens` writes synthetic and truly-empty screenshots at 360, 390, 768 and 1440 px to the ignored `private/screenshots/` (48 files: Daily, research, applications, growth, briefing, plus preparation and selected-growth with synthetic data, and stale, current-schedule and permission-blocked briefing states). (2) Contrast was measured, not assumed: `tests/journey/contrast.spec.ts` audits rendered text on all eight screens, hover states and the focus ring (details in DESIGN_SPEC section 7). Looking at the screenshots found two concrete defects that were fixed: nav tabs turned dark-on-dark on hover, and checkboxes were a 13 px browser-blue default. (3) Korean owner guide: [docs/OWNER_QUICKSTART.md](docs/OWNER_QUICKSTART.md). (4) Offline owner-label metrics: `src/shared/evaluation.ts`, `npm run eval:owner`, empty JSON template, unit tests with synthetic labels; existing `tests/eval/synthetic-cases.ts` was reused for rule checks. (5) [docs/FIRST_USE_CHECKLIST.md](docs/FIRST_USE_CHECKLIST.md) lists release gates as PASS, PARTIAL or NOT TESTED.

Local results (Windows, 2026-12-08): typecheck exit 0; `npx eslint .` clean; `npx vitest run` 184 passed, 2 skipped (15 new); after `npm run build`, journal Playwright 12 of 12 and foundation Playwright 7 of 7 passed with `REROOT_TEST_PORT=4290`. `npm run capture:screens` passed 2 of 2 on the last four runs; one earlier run failed once and did not reproduce in three reruns, cause unknown. Full `npm run verify` is left to CI.

Visually inspected: eight captured images opened (Daily 360 and empty Daily 1440; briefing, preparation, research 1440, selected-growth 360 and 390; empty applications 768). The other roughly 40 captures exist and were checked only by the no-overflow assertion. Not measured: screen reader, high-contrast mode, 200% zoom, real phone. Owner visual signoff is still required.

Not done and not claimed: real owner evaluation (NOT RUN, no labels exist), live provider or model checks, authenticated hosted environment, backup restore, full owner export, scheduled operation. Issue #1 stays open. Owner actions next: run the quickstart, label 5-10 real listings under `private/evaluation/`, run `npm run eval:owner`, review the screenshots. After that: controlled AI and provider evaluation, then private staging readiness. Career Atlas stays deferred until the owner approves the visual direction.

## Milestone 5A.1 — Guarded AI activation readiness (issue #24)

Branch `feature/ai-readiness` from main `1497bae` plus the merge (Verify run 48178974077 passed on Ubuntu and Windows before work began). **AI is not activated:** no key, no model listing, no Responses call, no price assumed, no money spent, no deployment. Issue #1 stays open.

Reviewed: the gateway against the vendor pages read on 2026-12-09 (dated sources and provenance in [docs/AI_READINESS.md](docs/AI_READINESS.md); parts of the Structured Outputs guide were read as a summary and must be re-read before a live call). Real defects found and fixed in `src/worker/ai.ts`: the wire schema still carried string-length keywords and a long UUID pattern whose support is unconfirmed, so a rejected request would have left a held reservation; `service_tier` was not pinned, so billing could differ from the reservation; `cache_write_tokens` was ignored; an input larger than the reserved context was reserved and then failed at the provider; the cache key ignored prompt and schema changes; a refusal or non-JSON answer collapsed into one generic error; a placeholder policy (`REPLACE_ME`) would have passed validation; `contextTokens` above 272000 could under-reserve long-context pricing; evidence IDs could repeat, a "ready" direction could cite only a preference, and CV quotes were not screened for contact details. Behavior kept: manual path, human approval, `store: false`, redirects refused, budget caps ($1 call, $2 user/day, $30 UTC month) unchanged and not relaxed.

Added: placeholder-proof policy with a deliberately invalid documented sample; `npm run eval:ai-contract` (24 synthetic mocked-transport answers in German, English and Korean, including adversarial ones); accounting and request-shape tests; [docs/AI_LIVE_SMOKE_PROTOCOL.md](docs/AI_LIVE_SMOKE_PROTOCOL.md) (at most 2 synthetic requests, USD 0.50 ceiling, stop conditions, ledger and dashboard check, manual reconciliation); two Korean error messages; quickstart, checklist, SECURITY and EVALUATION updates.

Also fixed (not part of the gateway): `tests/unit/briefing.test.ts` read the real clock while faking another, so two assertions failed on any date after 2026-12-08 (Berlin), including on clean main and in CI. The tests now pass their injected clock to the view; no assertion was removed.

Local results (Windows, 2026-12-09): typecheck exit 0; `npx eslint .` clean; `npx vitest run` 250 passed, 2 skipped (66 more tests than before); after `npm run build`, journal Playwright 12 of 12 and foundation Playwright 7 of 7 passed with `REROOT_TEST_PORT=4290`. Synthetic contract result: 24 of 24 handled as specified (6 accepted, 18 rejected; 0 of 18 unsupported answers accepted; 0 of 6 valid answers rejected). That checks the gateway's rules, not a live model. Full `npm run verify` is left to CI.

Still blocked or unverified: live model access, answer quality, billing accuracy, project retention and EU processing, any dashboard limit, a reasoning model's need for more than 2200 output tokens, manual-only reconciliation of held reservations (they never expire), real-owner evaluation, production authentication, backup and restore, visual signoff. Next: the owner configures a verified policy and approves the smoke protocol in writing; then the first real-job evaluation.

## Milestone 5B.1 — private release safety (branch `feature/private-release-safety`, issue #26)

Branch from main `5c4d7af` after merged-main Verify run 48192951614 passed. **Nothing was deployed, no remote resource was created, no key was used, no paid or live call was made, and no real data was touched or deleted.** Issue #1 stays open.

Authentication audit (offline, real Worker app, real signed tokens): missing, expired, wrong-issuer, wrong-audience, subject-less, foreign-key, `alg: none` and garbage tokens get a generic 401; an unregistered but validly signed identity gets 403 even with a forged email header; the same subject under another issuer gets 403; client-supplied user IDs are ignored; missing or malformed Access settings fail closed with 503; unknown API paths give JSON 404 and `no-store`; same-origin and JSON are required for mutations; the dev identity works only in journal dev mode on `127.0.0.1` or `localhost`. A second registered owner who knows every record ID of the first is refused on every command and the first owner's rows stay byte-identical. **No defect was found, so no existing guard was changed.** Hosted Access is NOT verified; [docs/PRIVATE_STAGING_CHECKLIST.md](docs/PRIVATE_STAGING_CHECKLIST.md) lists what the owner must approve and observe.

Added: `GET /api/journal/export` (versioned JSON, `no-store`, local download, no external send) and `POST /api/journal/reset` (typed phrase, current revision, same-origin, blocked while a briefing is queued or running, one transaction, every statement re-checks for an active run). Reset deletes personal content and cached model output and keeps the `ai_usage` ledger, the revision sequence and the identity row, so spend and held reservations never go down. A test compares the private-table lists with the migrated schema. A real bug class was closed on the way: the AI result cache write is now fenced to the journal revision it was computed from, so a late answer cannot reappear after a reset or edit. A Korean "내 데이터" page offers the export link and the reset form. `npm run db:backup` (read-only source, new names only under `private/`, integrity, foreign-key, count, relationship, migration and ledger checks, refuses remote targets and overwrites) was exercised on a synthetic local D1 file created by `wrangler d1 migrations apply --local --persist-to`, and a half-applied migration was recovered from a backup in a test. [docs/BACKUP_RESTORE.md](docs/BACKUP_RESTORE.md). The smoke protocol's USD 0.50 and two-call limit was only procedural; an optional `smoke` policy object now enforces it in the isolated database (`SMOKE_LIMIT`, 429) and the protocol says what it cannot do (provider invoice, the free model lookup). Shared test helpers live in `tests/support/`.

Local results (Windows, 2026-12-09): typecheck exit 0; `npx eslint .` clean; `npx vitest run` 318 passed, 2 skipped (68 more than before); after `npm run build`, journal Playwright 13 of 13 (new export and reset journey included) and foundation Playwright 7 of 7. Full `npm run verify` is left to CI.

Still blocked or unverified: hosted Access, staging, hosted D1 backup and Time Travel, real deletion on real data, deletion of earlier backups and export files (owner), live model access and billing, retention and EU processing, real-owner evaluation, visual signoff. Next: owner-approved AI smoke and real-job evaluation (5A.2); private staging only after explicit approval and gate review.

## Milestone 6A — product realignment (branch `feature/career-intelligence-spec`, issue #28)

Branch from main `963673e` after merged-main CI passed. **Documentation only: no code, migration, paid or live call, credential, remote resource or deployment.** Issue #1 stays open.

Realigned the owner-approved direction: REROOT is an evidence-grounded Career Navigator (discover value, find the match, grow with purpose), not primarily a job board or template generator. [PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md) v0.2 now defines eight capabilities (C1 Deep Identity Intelligence, C2 Market Intelligence, C3 Connecting the Dots, C4 Bidirectional Navigation, C5 Growth Intelligence, C6 Application Studio A–Z, C7 Career Atlas, C8 Ongoing Career Agent) with stable feature IDs F01–F26 (F01–F15 unchanged). [AGENT_SPEC.md](docs/AGENT_SPEC.md) gains the division of labour between deterministic code, model and owner, and planned typed contracts (`EvidenceProbe`, `IdentityProposal`, `RoleFamily`, `RequirementObservation`, `Connection`, `GrowthPlan` v2, `MasterRecord`, `CvDocument`, `LetterDocument`) with a compared hybrid decision for connections (rules baseline, model proposals, reference validator, owner confirmation; no graph database). [ROADMAP.md](docs/ROADMAP.md) Part II defines slices S1–S9 with dependencies and acceptance criteria. [EVALUATION.md](docs/EVALUATION.md) sections 7–9 separate deterministic contract tests from human and live semantic evaluation on fictional cross-domain cases and define CV, provenance, ATS and PDF checks. [DESIGN_SPEC.md](docs/DESIGN_SPEC.md) section 7 plans the new screens; DATA_SCHEMA, SECURITY and ARCHITECTURE record planned structures and the extra sensitivity of CVs. New [docs/IMPLEMENTATION_AUDIT.md](docs/IMPLEMENTATION_AUDIT.md) and a Korean [product summary](docs/PRODUCT_SUMMARY_KO.md).

Audit result in one line: infrastructure is largely complete, user-value completeness is low. The interview is a fixed Korean question list and skill detection is keyword rules over nine concept groups and four role phrases; "market intelligence" is an owner-selected reviewed sample with a closed five-skill vocabulary; the existing "CV" and "letter" drafts are bracketed scaffolds around raw fact text, with no finished CV, master record, versions or PDF export; there is no backward navigation, no growth roadmap and no Atlas. A mocked-transport pass says nothing about a live model.

Verification: documentation checks only (relative links resolve, feature IDs consistent, no stray escapes). No code changed, so typecheck, lint and unit tests were not re-run for this change; CI runs the full suite. Not verified: any claim about live behavior, quality or the owner's real use.

Tradeoffs and blockers: semantic quality needs human and live evaluation that costs money and needs the owner's approval (smoke first: at most 2 synthetic requests, USD 0.50); every slice that adds a table needs a migration the owner approves; the PDF method is decided in S5 (browser print preferred so no document text leaves the device). Recommended next issue: **S1 Deep Identity Intelligence, offline contracts and validators**; if the owner needs a usable application sooner, S5-lite (a CV and letter from existing confirmed facts) first.

## Milestone 6B — Deep Identity Intelligence, offline (branch `feature/deep-identity`, issue #30)

Branch from main after PR #29. **No migration, paid or live call, credential, remote resource or deployment.** Issue #1's real-owner gates stay in force (the legacy issue is deleted, the gates are not).

Delivered and verified offline:
- **Contracts** ([src/shared/identity.ts](src/shared/identity.ts), `identity-v1`): `EvidenceProbe` (one missing dimension, a Korean question and purpose, a reference to an owned fact) and `IdentityProposal` (items with status observed, interpretation, aspiration or unknown, exact quote, cited confirmed fact IDs, skill key, explanation, limitation, follow-up; pinned to the profile key and revision). Flat schema with nullable fields so it is strict-mode compatible.
- **Adaptive probe planner** `planProbe`: situation, action, outcome, tool and language for experiences; constraint for mandatory or preferred conditions; interest for exploration. It finishes a started experience first, never repeats a question, treats a skip as a decision, re-asks after a fact is reworded and keeps the earlier generic question list as the fallback. Coverage is derived from stored turns, so nothing new is persisted.
- **Mechanical validation** `checkIdentityItem` / `reviewProposal`: quote must be a verbatim substring of an owned source; fact IDs must be owned and confirmed (an aspiration never counts as evidence); contact details and URLs, sensitive terms, unsupported numbers, titles and credentials are rejected; instruction-like source text is rejected and kept out of any model input; stale or duplicate proposals are refused as a whole.
- **Owner review command** `identity_confirm` (revision-checked, [src/worker/journal.ts](src/worker/journal.ts)): re-validates against current records and stores only the owner's own wording plus the source quote as an ordinary `fact`. Unknown is never confirmable; an aspiration is stored as mode `explore` with an interest-type kind. Model or rule prose (explanation, limitation, skill label) is never stored.
- **AI path, hard-disabled** ([src/worker/identity-ai.ts](src/worker/identity-ai.ts)): versioned prompt `identity-proposal-v1`, strict wire schema, request builder that is never sent, answer reader that validates fixture or model output like any other. No environment switch, no fetch, no key, no budget use. `requestIdentityProposal` always rejects with `IDENTITY_LIVE_DISABLED`.
- **UI** (Interview page, [src/web/Identity.tsx](src/web/Identity.tsx)): planned question with its purpose, then for the chosen answer an original-quote card per candidate, labelled by text, a marker and border style (fact, interpretation, aspiration, unknown), with reason and limit, an editable owner wording, confirm or correct-and-save, and reject. Candidates come from the free rules path and say they are keyword rules, not AI analysis.

Verification: see [TEST_REPORT.md](docs/TEST_REPORT.md) Milestone 6B.

**Not delivered, disclosed gaps (a migration needs owner approval):**
1. The four-way status and probe metadata are not persisted. A confirmed item becomes a normal fact, so its status survives only as its mode, and its structured limitation and evidence link survive only in the quote and the owner's text.
2. Reject is session-local; a rejected interpretation can reappear after a reload.
3. No live semantic quality was measured. Fixtures are hand-written test data, not model output.
4. The checks are mechanical. They do not catch an invented tool name, a paraphrased invention, or inflation without a title word (for example "leadership"); these are tested as documented limits that need a human.

**Minimal schema proposed for approval (not written):** one table `identity_reviews(user_id, id, content JSON, PRIMARY KEY(user_id,id))` holding the item, its status, the decision (confirmed, corrected, rejected), the resulting fact ID and the profile revision; added to `CONTENT_TABLES` for export, reset and backup, with a composite foreign key on `(user_id, fact_id)`. This would persist rejections and the evidence link.

Recommended next issue: **S2 Market requirement and role intelligence**, or **S5-lite** (a CV and letter from confirmed facts) if a usable application is needed sooner. The schema above can ride along with whichever slice needs it, after approval. Do not merge or deploy without the owner's instruction.

## Milestone 6C — Market Intelligence, offline (branch `feature/market-intelligence`, issue #32)

Branch from main `d7cc341` after merged-main CI passed. **No migration, paid or live call, credential, remote resource, provider call or deployment.** Issue #1's real-owner gates remain mandatory.

Delivered and verified offline:
- **Contracts** ([src/shared/market.ts](src/shared/market.ts), `market-v1`): `RoleFamily` (owner-editable name, bilingual terms with origin and confirmation, current / target / adjacent / exploratory), `RequirementObservation` (owned job ID, exact stored quote, mandatory / preferred / responsibility / unclear, category skill / credential / condition / unclear, skill key and label, origin and confirmed flag, source by reference), `SearchPlan` and a sample summary pinned to the profile key, profile revision and each job's review revision.
- **Normalizer baseline:** an extensible catalog of twelve concepts (onboarding and training, operations and vendor coordination, process improvement, communication, customer support, project coordination, data analysis, SQL, Python, Excel, German, English) with German, English and Korean terms, plus custom owner labels. It separates credentials and work conditions from skills, holds back negated lines ("no SQL required"), and returns several candidates for a multi-skill line instead of choosing. Output is a proposal only; instruction-like text is never labelled.
- **Demand summary:** reuses Growth's inclusion rules (each reliable vacancy once, newest review wins; dismissed, repeated link, no stored review and review older than the last profile change are excluded and counted; a job without an identifiable link stays an example). Below five distinct identifiable jobs no count is shown, only examples. At five or more it shows jobs per skill out of the denominator, the owner-confirmed count, mandatory / preferred / responsibility / unclear, date range and source domains. No market claim, no active-status claim.
- **Search-plan preview:** bilingual terms from a role family, adjacent roles from confirmed facts labelled exploratory. Only owner-confirmed terms enter the query list (at most 12, at most 4 words each); contact data, links, sensitive words, long numbers, instruction-like text and sentences copied from the owner's facts are blocked. It never executes; manual search is unchanged and its permission is separate from scheduled briefings.
- **Disabled semantic path** ([src/worker/market-ai.ts](src/worker/market-ai.ts)): versioned prompt `market-extraction-v1`, strict schema, request builder never sent. `readMarketAnswer` rejects a foreign job, an invented or changed requirement line, instruction-like lines, stale jobs, inconsistent labels, and an answer made against an older profile or review. Accepted items are proposals (`confirmed:false`) labelled fixture or model. `MARKET_LIVE_ENABLED` is a constant; `requestMarketExtraction` always rejects.
- **UI** ([src/web/Market.tsx](src/web/Market.tsx)) under 성장 탐색, in a collapsed section so Growth is unchanged: choose a role family and its relation, pick saved jobs (each shows why it is or is not counted), read the summary with empty, small-sample and stale states, review every original line and correct its type, skill, label or kind, and preview the search plan.
- **S1 follow-up check:** inspected how an identity confirmation is fenced. Profile pin, journal revision and full re-validation of the item against current records already refuse edited facts, removed facts, changed quotes and older revisions; turns are append-only and cannot be rewritten. **No defect was demonstrated, so no code was changed.** Five regression tests lock this. `basis.revision` is not sent by the command; that is covered by the journal revision check and re-validation. The S1 disclosures stay: rejection is session-local and structured evidence provenance is not persisted.

Verification: see [TEST_REPORT.md](docs/TEST_REPORT.md) Milestone 6C.

**Not delivered, disclosed gaps:**
1. Role families, label corrections, confirmed terms and the selected sample live only in the browser for the current visit. Nothing persists, and nothing in the UI says otherwise. They are not in export, reset or backup because they are not stored.
2. The normalizer matches word prefixes. It misses the tail of a German compound ("Lieferantenkommunikation"), invented tool names, paraphrases and a word used in another sense ("our customer base"); a person must judge those. These are tested as limits.
3. No live semantic quality was measured; fixtures are hand-written, fictional and not market data.
4. Role-level patterns come only from the owner's saved sample. Existing provider data is not stored in bulk and no new provider was added.

**Persistence proposal for approval (not written):** see [DATA_SCHEMA.md](docs/DATA_SCHEMA.md) "Proposed durable schema for S1 and S2". Recommended order: approve one migration that covers `identity_reviews` (S1) and the S2 tables together, then wire export, reset and backup in the same change.

Recommended next issue: the approved persistence slice (identity and market tables, with export, reset and backup), then S3 Connecting the Dots. S5-lite remains the owner's option if an application is needed sooner. Do not merge or deploy without the owner's instruction.

## Milestone 6C persistence — durable identity and market memory (branch `feature/intelligence-memory`, issue #34)

Owner approval (issue #34, AskUserQuestion answer "로컬·테스트 범위만 승인"): one scoped migration, `0009_intelligence_memory.sql`, for exactly five private tables (`identity_reviews`, `market_role_families`, `market_terms`, `market_observations`, `market_sample_jobs`), applied to **local and test databases only**. It does NOT authorize a remote or production migration, deployment, live or paid model/provider calls, real owner data, or any other schema change.

Delivered and verified locally with synthetic data:
- **Migration 0009** (additive; existing rows untouched, proven from a populated 0008 database): owner-first composite keys and FKs, bounded JSON, CHECKs for the review and observation rules, a trigger that removes reviews sourced from a removed fact.
- **Identity reviews:** a confirmation writes the fact, the review and the revision bump in one batch. Rejection and "skip" are stored, so an identical still-current proposal does not return. The server stores the evidence hash at decision time; if the source text changes (or the quote is gone) the old rejection stops hiding the proposal and the UI says so. The owner can reconsider a rejection (`identity_review_clear`); a confirmation cannot be cleared that way (remove the fact instead, which cascades). Unknown never becomes a fact; an aspiration stays `explore`. Raw model output is never stored (none exists yet). Earlier facts have no invented review history.
- **Market memory:** `market_family_save` (full replace of terms, sample and corrections in one batch, server-issued UUID), `market_family_delete` (cascade), `market_revalidate`. The server re-derives every job review revision, rejects foreign IDs, repeated samples, quotes not in the stored job, invalid or sensitive terms, bad origin/confirmation combinations and stale writes. Only owner corrections (and optionally proposals) are stored; the summary stays computed. A saved label is stale when its job was re-reviewed; stale labels are excluded from counts and shown, and the owner can revalidate explicitly (labels whose quote no longer exists are dropped).
- **Stable IDs:** a stored family's UI ID is `f-<uuid>`; catalog slugs (market-v1) are never stored as IDs, so custom names cannot collide with them. Adapters live in `src/shared/memory.ts`.
- **Privacy/backup:** `CONTENT_TABLES` and export/reset include the five tables in child-first order; `concept_keys` decodes as JSON; the backup manifest gains five relationship checks and restore compares only the keys a manifest contains, so older backups still restore.
- **UI (Korean, no redesign):** Identity card rejection is persistent with a history list and "다시 검토하기"; the Market section lists saved families (open, delete with confirmation, revalidate), shows saved/unsaved state, warns before discarding changes and on page leave.

Verification: [TEST_REPORT.md](docs/TEST_REPORT.md) Milestone 6C persistence.

**Limitations / still required:** the semantic quality gates and the deleted legacy issue #1 real-owner gates remain mandatory and untouched. No remote migration was run; the owner must separately approve applying 0009 to staging or production. Fact removal deletes its reviews, so a rejection of a removed fact's text is forgotten by design. The saved family name is the lookup key in the UI after a first save; two simultaneous first saves of the same name in two windows end in `DUPLICATE_FAMILY`. The normalizer and rule limits listed under 6C Market are unchanged.

Next: S3 Connecting the Dots, or the owner's separate approval to apply 0009 remotely. Do not merge or deploy without the owner's instruction.

### Milestone 6C persistence — PM review follow-up (PR #35, issue #34)

Scope unchanged: local/test databases only, the same five private tables; no remote migration, deployment, live or paid call. PR #35 had already been merged when the review arrived and its branch deleted, so `feature/intelligence-memory` was recreated from main (`165b66e`) for this fix. Not merged, not deployed.

1. **Identity evidence chain.** A review now stores the cited fact IDs with a per-fact fingerprint inside its validated JSON `content` (`evidence`, at most 6) and returns it through the typed row (`evidence`, `evidenceRecorded`) and the export. `current` now requires: source unchanged and quote present, every cited fact still owned, still confirmed (an aspiration may cite a preference) and unchanged, review version equal to the current rule version, and for an interpretation a recorded chain. The suppression key (`slot`) includes a fingerprint of the sorted evidence set, so a different cited set is a different proposal and an old rejection cannot hide it. Migration `0010_identity_evidence_chain.sql` (trigger only, no new table or column) removes a review when ANY cited fact is deleted, JSON references included. The owner-confirmed fact a review created is the owner's own sentence: it stays until the owner removes it (or resets), and its review follows it through the existing FK. Reviews written before 0010 have no evidence list; none is invented, and an old interpretation review is shown as no longer current.
2. **Stale market labels.** Each submitted observation carries `reviewRevision` (the job review it was made against). The server accepts it only when it equals the job's stored review revision, or when it is an unchanged, already saved stale label (which then stays stale with its old pin). A label made or edited against changed evidence is refused with `MARKET_STALE`. The editor keeps stale labels in a visible list instead of dropping them, excludes them from counts, and the owner either re-confirms against the changed review, removes them, or revalidates. A family edit that touches only the name or terms preserves stale labels. Sample eligibility is independent of label freshness.
3. **Market UX.** Choosing another family detaches from the saved one (with confirmation), so a save creates a new family instead of overwriting; "새 직무군 시작" resets; the family name is editable; a restored custom skill label reopens as a custom label with its text.

Verification: TEST_REPORT.md "PM review follow-up". Limitations: the evidence fingerprint covers fact text and quote only (not kind or mode); the evidence-set key in `slot` is a 53-bit non-cryptographic fingerprint used for identity, not security; a legacy review cannot be upgraded retroactively.

## Milestone 6C integrity — Intelligence Memory (branch `fix/intelligence-memory-integrity`, issue #36)

Migration approval record (issue #36): migration 0010 (trigger replacement only; no new table or column) had been merged in PR #37 before this issue asked for separate approval. The owner was asked and **retroactively approved 0010 for local/test databases only** ("0010을 로컬·테스트 범위로 소급 승인"). Remote or production application remains unapproved. **This issue adds no migration.** No real data, remote resource, paid/live call or deployment. Real-owner evaluation gate (deleted legacy issue #1) remains required.

Most of the provenance and freshness fixes already landed in PR #37. This issue audited them against the acceptance list and closed the remaining gaps:
1. **Legacy and trust (identity).** Rows gain `trust`: `verified`, `incomplete` (an interpretation stored before evidence was recorded; no IDs are reconstructed) or `changed`. `trustedReviews()` returns only verified rows, so incomplete, changed or old-version reviews are excluded from trusted input for S3. New command `identity_review_revalidate`: only the owner can restate which confirmed facts an incomplete review rests on; the server checks ownership, confirmation, uniqueness and the pinned profile, fingerprints them now, and refuses a clash with another row (`REVIEW_EXISTS`) or an already complete review (`REVIEW_COMPLETE`). The unique key is not changed: the evidence set is part of `slot`, so different sets are different rows; re-deciding the same set updates that row by design.
2. **Market revalidation is explicit.** Saving can keep a stale label unchanged, remove it, or replace it with a different (deliberate) correction made against the current review; re-pinning the same label through a save is refused (`MARKET_STALE`). `market_revalidate` now names exact `{jobId, quote}` items; unknown or repeated items are refused; a label whose quote is gone is removed. The journal revision fence stays in addition.
3. **UX.** Per-label "다시 확인" (disabled while unsaved changes exist, then reloaded from the server pin), unsaved warning when removing the open family, history shows trust state and a fact chooser for incomplete reviews.

Limitations: the fingerprint covers fact text and quote only; the evidence-set key is a 53-bit non-cryptographic identity key; incomplete reviews stay visible but untrusted until restated.

## Milestone 6D — Connecting the Dots (branch `feature/connecting-dots`, issue #39)

**No migration.** Everything is computed from stored S1/S2 inputs on each visit; owner review decisions (확인/수정/거절) live only in browser state and are labelled "이번 방문에서만" in the UI. No real data, remote resource, paid/live call, external send or deployment. Legacy deleted-#1 real-owner gates remain required.

Delivered (offline, synthetic):
1. **Contract `connection-v1`** (`src/shared/connections.ts`): 0 to 6 evidence references (fact ID, entry source, chain `verified`/`unverified`/`none`, review ID), normalized skill, target (exact stored job line, or trusted market observations of a saved family), relation `direct|transferable|adjacent|gap|unknown`, qualitative strength, rationale, limitation, contradiction, next verification, optional selling point, origin rule/model/owner, status proposed/confirmed/rejected, basis (profile key/revision, job review revision). No percentage field. `unknown` is separate from `gap`.
2. **Validator `checkConnection`** against current records: ownership, mode `fact`, evidence kind, honest chain, job freshness and exact stored quote, observation trust (fresh, confirmed, not ignored, in the sample), relation shape and strength caps, mandatory-not-met, numbers/titles/credentials, contact/sensitive/instruction text.
3. **Deterministic baseline `buildConnections`**: transferable/adjacent links shown as hypotheses; direct only for a named tool or language and never on a mandatory line the owner has not marked met; adjacent always weak, no selling point; gap only from the owner's own "gap"; otherwise `unknown` with one concrete next check. Stale, unreviewed or dismissed jobs are never connected.
4. **Navigation** (`forwardView`, `backwardView`): forward = confirmed experience → saved/catalog role families (hypothesis, never readiness) → saved vacancies in existing assessment bands with unknown mandatory lines; backward = owner-selected saved family → trusted observations → owner state (only the owner's review sets met/partial/gap) with the rule hypothesis shown separately, counts only at five or more distinct jobs, dates, next check, apply-while-learning list.
5. **Disabled semantic path** (`src/worker/connection-ai.ts`, `connection-proposal-v1`): constant-disabled flag, strict Structured Outputs schema, request body (store:false) built but never sent, `readConnectionAnswer` that derives provenance from the owner's records. No route, key, fetch or budget use.
6. **UI** (`src/web/Connections.tsx`, on the 성장 탐색 page below the market sample): side-by-side forward/backward views and evidence-chain cards with source quote, job quote, relation/strength, why/limit/next check, session-only confirm/edit/reject, stale and unknown state, relation filter; mobile-safe grid.

Verification (local, synthetic): `npx tsc --noEmit` clean; `npx eslint .` clean; `npx vitest run` 532 passed, 2 skipped; `npx vite build` ok; journal Playwright 21 passed (new `y-connections.spec.ts`: chain card, unknown vs gap, keyboard review, rejected fabricated edit, review not persisted after reload, no extra API call, 375px no horizontal overflow); foundation Playwright 7 passed. The journey found and fixed a UI bug (origin label ignored the owner's edit).

Limitations: reviews are not durable; rule links are word overlap on a 12-concept catalog (mechanical, not semantic truth); model proposal quality is unverified (live path disabled); a family-target connection is validated but the baseline builds job-line targets only; Atlas, graph store and CV rewriting are not built.

**Persistence proposal (needs separate explicit approval, nothing written):** `connection_reviews(user_id, id, fact_ids JSON via connection_facts, job_id, quote, skill_key, relation, status, content, basis_profile_key, basis_profile_revision, basis_review_revision, created_at)` with PK `(user_id, id)`, composite FKs to `career_facts` and `jobs` ON DELETE CASCADE, plus `connection_facts(user_id, connection_id, fact_id)` composite FKs; included in export, reset and backup; stale computed on read.

Next: durable connection review if approved, then S4 growth plan, then S5.

## Milestone 6D persistence — Durable Connection Memory (branch `feature/connection-memory`, issue #41)

Migration 0011 approved by the owner for local/test databases only (see DECISIONS.md). No remote migration, deployment, live/paid call or real data. Real-owner and live evaluation gates remain required.

Delivered: stricter `checkConnection` (per-target review pins, family-target validation, mandatory-line and gap rules, text-field checks), owner decisions persisted atomically with the journal revision, included in export/reset/backup, Korean UI showing saved/stale/unsaved state.

Verification (local, synthetic; Linux): `npm run typecheck` clean; `npm run lint` clean; `npx vitest run` 581 passed, 2 skipped; `npm run db:migrate:local` applies 0011; `npm run build` ok; Playwright foundation 7 passed and journal 22 passed (run with the pre-installed Chromium via a temporary config, because the pinned Playwright build is not installed here). Windows/Ubuntu CI not yet run.

Limitations: rule links remain word overlap on a small catalog; model proposals stay disabled; docs DATA_SCHEMA/SECURITY/BACKUP_RESTORE were not re-audited in this handoff.

Next: CI on the PR, then S4 growth plan.

## Milestone 6E — S4 Growth Intelligence (branch `feature/growth-intelligence`, issue #43)

**No migration.** Computed preview only (`growth-plan-v2`); time budget, effort overrides, owner-provided resource links and the accepted plan are session-only and labelled so. No real data, remote resource, paid/live call, web search, external send or deployment. Migration 0011 stays approved for local/test only. Legacy real-owner and live gates remain required.

Delivered:
1. **S3 handoff audit.** DATA_SCHEMA, ROADMAP, IMPLEMENTATION_AUDIT, AGENT_SPEC, SECURITY, BACKUP_RESTORE now describe the three 0011 tables, approval scope, cascade/export/reset/backup and limits. Demonstrable defect found and fixed: a stored family-target connection kept validating after a newer copy of the same vacancy displaced the cited job from the deduplicated sample; it is now `FAMILY_MISMATCH` (stale, text kept). Regression test written first and seen failing.
2. **`src/shared/growth-plan.ts`**: `GrowthPlan`/`PlanItem` with family, exact requirement refs and review pins, owner-only state, tier and reason with inputs, task, deliverable, completion evidence, estimated effort (owner override), week allocation, resources, provenance. Kinds: verify_unknown, develop_skill, language, credential, condition. Unknown gets verification, never training. Counts only at five or more distinct vacancies. `planFreshness` reports changes against an accepted snapshot without rewriting it.
3. **UI** `src/web/GrowthPlan.tsx` on 성장 탐색: target family, editable constraints, priority list with rationale, weekly timeline, owner resource links (https only), apply-while-learning by existing assessment band, accepted-plan stale banner, explicit session-only label, empty and small-sample states.

Verification (local, synthetic, Linux): `npm run typecheck` clean; `npm run lint` clean; `npx vitest run` 605 passed, 2 skipped; `npm run db:migrate:local` nothing to apply (0011 already current); `npm run build` ok; Playwright foundation 7 passed, journal 24 passed (pre-installed Chromium via a temporary uncommitted config). Windows/Ubuntu CI pending on the PR.

Limitations: no durable plan or history; effort values are rule estimates and exercise templates are generic (SQL, Excel, Python, German, English, one fallback); no resource lookup; the rule skill mapping covers a 12-concept catalog; the model path does not exist; semantic quality and real-owner usefulness are unmeasured. The item key for credentials and conditions uses a non-cryptographic hash of the normalized line.

Next: S5 Intelligent CV Studio; a durable S4 plan only with a separate local/test proposal and explicit owner approval.

## Milestone 6F — S5 CV Studio (branch `feature/cv-studio`, issue #45)

Migration **0012 approved by the owner for local and test databases only** (answer "0012 로컬·테스트 한정 승인"); not applied anywhere remote. No real data, remote resource, paid/live call, model, key, route, external PDF service, external send or deployment. Legacy real-owner and live gates remain required.

S4 handoff: PR #44 merged (`388ea62`); merged-main CI Ubuntu and Windows success. One Windows job first failed on a 10 s hook timeout in `backup-restore.test.ts` and passed on a single re-run of the failed job (suspected runner slowness, not confirmed). S4 plan, edits and resources remain **session-only**; CV does not depend on them.

Delivered:
1. **Contracts and engine** `src/shared/cv.ts`: `MasterEntry` (header, employment, education, project, language, qualification, skill; exact fields, year or year-month precision, unknown dates explicit), `CvDocument` and `LetterDocument` (`document-v1`), deterministic builders for German and English, tailoring by overlap with the saved job's stored requirement lines and still-valid owner-confirmed connections, `checkDocument` (structured fields equal the master record, fact lines verbatim, template wording fixed, recipient from the stored job), `reviewReadiness`, `versionState`, `exportable`, `plainText`. Mandatory unknown and gap requirements are listed and never claimed.
2. **Persistence** (migration 0012, `src/worker/cv.ts`, `src/shared/cv-commands.ts`): `master_entry_save/delete`, `document_save` (append-only, `expectedSeq` conflict check, re-validation on write, "reviewed" refused when not ready). In export, reset and backup; existing `application_drafts` untouched.
3. **UI** `src/web/CvStudio.tsx` (page "서류 작성"): master record form with proposals from existing facts (titles, employers, dates left empty), build generic/tailored CV or cover letter, editable lines with explicit verification, why and limits panel, versions list with stale/invalid states, clean print view and print CSS (one column, no provenance), acknowledgement before printing placeholders or Korean text.

Verification (local, synthetic, Linux): `npm run typecheck` clean; `npm run lint` clean; `npx vitest run` 654 passed, 2 skipped; `npm run db:migrate:local` applies 0012; `npm run build` ok; Playwright foundation 7 passed, journal 27 passed (pre-installed Chromium via a temporary uncommitted config), including a Chromium PDF read back with pdf.js. Windows/Ubuntu CI pending on the PR.

Limitations: text is the owner's own fact text and is not translated or polished; claim checks compare surface tokens only; profile summary and motivation are placeholders unless a matching confirmed fact exists; letters use 3 evidence facts at most; the connection-based ranking reason is rarely distinct from word overlap and its positive path is untested; semantic quality and real-owner usefulness are unmeasured; no semantic generation path exists.

Next: S6 remaining application artifacts; a durable S4 plan only with separate explicit approval; remote 0012 needs owner approval.

## Milestone 6G — S6.1 Application Studio: motivation letter and application email (branch `feature/application-materials`, issue #47)

Migration **0013 approved by the owner for local and test databases only** (answer "0013 로컬·테스트 한정 승인"); not applied anywhere remote. No real data, remote resource, paid/live call, model, key, route, mail connector, external send, attachment upload or deployment. Legacy real-owner (#1) and live-evaluation gates remain required.

S5 handoff: PR #46 merged (`e0b25f5`); feature CI Ubuntu and Windows success and merged-main CI success per the issue baseline. Remaining S5 limitations (unchanged): fact text is used verbatim and is not translated or polished; no semantic generation adapter exists. The one S5 gap named in the handoff, the untested positive connection case, is now covered: `cv-memory.test.ts` confirms an adjacent connection (customer-support to communication, no word overlap) and shows the connected older entry moving before a newer unconnected one, with reason `connection`, and returning to date order after the decision is rejected. No S5 defect was found, so no S5 code changed beyond exporting helpers. `application_drafts` and every 0012 `document_versions` row are untouched; the S4 durable plan stays pending separate approval.

Delivered:
1. **Contracts and engine** `src/shared/materials.ts` (`material-v1`): `MotivationLetter` and `ApplicationEmail` per saved application, with exact company and position, exact stored requirement references, cited confirmed fact ids, master entry refs, DE/EN, purpose, evidence-linked editable lines (reusing the CV `line` primitive with origins `fact`, `template`, `owner_edit`), optional owner-input contact name and recipient e-mail, subject, greeting, closing, visible `[placeholders]`, basis pins, and an explicit review status. Free deterministic templates; the owner's reasons, contact name and e-mail are never inferred. The email carries an attachment checklist (existing owner-selected versions or a file the owner will attach) whose status is computed on read and never says "attached" or "sent". A confirmed `transition` fact may be quoted verbatim; aspirations, interests and nationality never feed a reason.
2. **Persistence** (migration 0013, `src/worker/materials.ts`, `src/shared/material-commands.ts`): `material_save` (append-only, `expectedSeq` fence, re-validation on write, "reviewed" refused when not ready, `ATTACHMENT_MISSING`). Tables `material_versions` and `material_version_facts` with owner-scoped composite FKs, a BEFORE UPDATE abort trigger and a cascade trigger that removes a version when a cited fact is deleted. In export, reset and backup manifest; 0012 and `application_drafts` untouched.
3. **Disabled semantic proposal contract** `src/shared/materials-proposal.ts`: strict schema and a validator with fixture tests; hard-disabled constant, no route, key, fetch or budget call. An accepted proposal becomes an unverified owner edit, never a fact line.
4. **UI** `src/web/Materials.tsx` under the 서류 작성 page: choose application, artifact and language; nothing is generated until the owner asks (the motivation letter is labelled optional); editable lines with why and limits panel, the exact requirement references, unknown mandatory requirements, attachment checklist, versions with current/stale/invalid, clean text copy, `.txt` download and one-column print (only the chosen document prints).

Verification (local, synthetic, Linux): see [the test report](docs/TEST_REPORT.md).

Limitations: wording is fixed templates plus the owner's own text and is not translated or polished; claim checks compare surface tokens only; no semantic drafting (adapter disabled); attachments are a checklist and are never read or uploaded; recipient contact is typed by the owner; remote 0011, 0012 and 0013 need owner approval.

Next: S6 remaining artifacts (interview preparation) or the S4 durable plan, each only with its own approval.

## Milestone 6H — S6.2 Professional Profile and Portfolio Studio (branch `feature/professional-profile`, issue #49)

Migration **0014 approved by the owner for local and test databases only** (answer "0014 로컬·테스트 한정 승인"); not applied anywhere remote. No real data, remote resource, paid/live call, model, key, route, platform integration, scraping, login, upload, publication or deployment. Legacy real-owner (#1) and live-evaluation gates remain required.

S6.1 handoff: PR #48 merged by the owner's choice after green feature CI (Ubuntu and Windows; one Windows job first failed on the known 10 s `backup-restore.test.ts` hook timeout / EBUSY and passed on a single re-run of that job; cause unconfirmed). Main CI on merge commit `61c5595` passed on both OS. Inspection of the materials validators, privacy lifecycle, export, reset and backup found no demonstrated regression, so no S6.1 code changed. Approval record: 0013 local/test only.

Delivered:
1. **Contracts and engine** `src/shared/profiles.ts` (`profile-v1`): LinkedIn and Xing profile drafts (general or one owner-saved target family) with exact master header, titles, employers, periods and confirmed fact lines (the CV section validator is reused), headline and about text as visible placeholders unless the owner writes them, aspirations quoted verbatim in their own list and refused among experience lines, owner-reviewed connections only as hypotheses (re-validated against current trusted connections, left out of the clean export), DE/EN templates, no automatic translation, no assertion of platform limits. Portfolio case studies (situation, task, action, result, tools, deliverable, optional owner-typed https link, private verbatim evidence) for a master project or employment entry, or an unattached project or achievement fact; family relatedness is concept overlap only and says so.
2. **Persistence** (migration 0014, `src/worker/profiles.ts`, `src/shared/profile-commands.ts`): `profile_save` (append-only, `expectedSeq` fence, re-validation on write, "reviewed" refused when not ready). Tables `profile_versions` and `profile_version_facts` with owner-scoped keys, an abort-on-update trigger and a delete-version-with-fact trigger; in export, reset and backup. 0012, 0013 and existing tables untouched.
3. **Disabled semantic contract**: `reviewProfileProposal` shares the mechanical rejections with application materials; constant flag, no route, key, fetch or budget call.
4. **UI** `src/web/Profiles.tsx` under 서류 작성: choose material, language, general or target family and case subject; nothing is built until asked; editable lines, why and limits, identifier and confidentiality warnings, versions with current/stale/invalid, clean copy, `.txt` download and one-column print of only the chosen document.

Verification (local, synthetic, Linux): see [the test report](docs/TEST_REPORT.md).

Limitations: wording is templates plus the owner's own text, not translated or polished; claim checks compare surface tokens only; relatedness to a family is concept overlap, not qualification; platform field limits are not checked; semantic drafting is disabled; remote 0011 to 0014 need owner approval.

Next: S6.3 interview STAR and follow-up/thank-you; S7 Atlas; S8 live evaluation only with explicit approval. S4 durable plan and S5 semantic drafting remain pending.

## Milestone 6I — S6.3 Interview Intelligence (branch `feature/interview-intelligence`, issue #51)

Migration **0015 approved by the owner for local and test databases only** (answer "0015 로컬·테스트 한정 승인"); not applied anywhere remote. 0012 to 0014 untouched. No real data, remote resource, paid/live call, model, key, new route, microphone, recording, third-party service, external send or deployment. Legacy real-owner (#1) and live-evaluation gates remain required.

S6.2 handoff: PR #50 merged as `d23a882` by the owner's choice after green CI (feature runs 48358015512 and 48357998319, main run 48361383121). Its limits stand: templates plus owner text, surface-token claim checks, concept-overlap relatedness, platform field limits not checked, semantic drafting disabled. No profile-version deletion or ownership regression was found; nothing was changed there.

Delivered:
1. **Computed question plan** (`src/shared/interview.ts`, `interview-v1`): at most 14 DE/EN questions per saved application, never stored: two common motivation questions, up to 6 mandatory and 2 preferred requirement questions (gap, unknown, partial, then met; original-language quote embedded verbatim), three generic questions the owner can ask (no company facts). Each question carries a stable id (hash of kind and quote), category, origin (common or requirement), the owner's current assessment (gap and unknown kept apart), linked confirmed fact ids, reviewed connections as labelled hypotheses (never proof), a heuristic difficulty and the missing items. The owner's job conditions are listed apart from abilities. The UI says practice questions are not a forecast of what is asked.
2. **STAR answer** (`star_answer`): situation, task, action, result, outcome kind (reported, hypothesis, none), reflection or gap next step, owner-selected confirmed facts quoted verbatim as private evidence, revisit flag. Validated against current records (unknown application, job or question, changed requirement, foreign or unconfirmed fact, altered fact or template text, instruction-like text); "reviewed" is refused for unverified owner edits and unsupported numbers, titles and credentials.
3. **Practice mode** (`src/web/Interview.tsx`, page 서류 작성): one question at a time, previous and next, optional answer, example outline, deterministic checklist (evidence, STAR completeness, result, requirement overlap, unsupported claims, gap next step) with no score and no readiness or hiring claim, fixed follow-up questions chosen from what the answer leaves open, revisit list, clean notes copy and `.txt` download without evidence or provenance. Keyboard operable, no horizontal overflow at 375 px.
4. **Persistence** (migration 0015, `src/worker/interview.ts`, `interview-commands.ts`): `interview_save` (append-only, `expectedSeq` fence, re-validation on write). Tables `interview_versions` (composite FK to applications, cascade) and `interview_version_facts` with an abort-on-update trigger and a delete-version-with-fact trigger; in export, reset and backup. Tracker statuses and facts are never changed.
5. **Disabled semantic contract**: `INTERVIEW_LIVE_ENABLED=false`, `reviewInterviewProposal` reuses the shared mechanical rejections, `requestInterviewProposal` returns DISABLED; no gateway path added.

Verification (local, synthetic, Linux): see [the test report](docs/TEST_REPORT.md).

Review fix: claims rest only on the selected evidence set; vacancy wording is context, not proof; aspirations are not evidence; notes label unstated and hypothetical results.

Limitations: question wording is fixed templates plus the original requirement quote, not translated or tailored; the checklist matches surface tokens and concept overlap only and judges no language ability; follow-ups are fixed practice prompts; no audio; remote 0011 to 0015 need owner approval.

Next: S6.4 follow-up and thank-you email; S7 Atlas; S8 live evaluation only with explicit approval. S4 durable plan and S5 semantic drafting remain pending.

## Milestone 6J — S6.4 Application Communication (branch `feature/application-communication`, issue #53)

Migration **0016 approved by the owner for local and test databases only** (answer "0016 로컬·테스트 한정 승인"), requested because 0013 `material_versions` allows only two kinds and the tracker has no interview date, attendance or reply field. Not applied anywhere remote; 0012 to 0015 untouched. No real data, remote resource, paid/live call, model, key, mail, calendar, notification, external send or deployment. Legacy real-owner (#1) and live-evaluation gates remain required.

S6.3 handoff (gate for this issue): PM review of PR #52 found that `starReadiness` let a personal claim borrow a number, title or credential from the vacancy or from an unrelated cited fact. Fixed on the PR (commit `623cf56`): claims rest only on the owner's selected evidence, goals/interests/transitions are refused as achievement evidence, notes label unstated and hypothetical results. Feature CI run 48383454617 (pull_request) and 48383445086 (push) passed on Windows and Ubuntu; PR #52 merged as `8bf82a3`; main CI run 48387157922 passed. S6.3 limits stand (fixed question templates, surface-token checks, no audio).

Delivered:
1. **Typed contract** (`src/shared/communication.ts`, `communication-v1`): `application_follow_up`, `interview_thank_you`, `status_inquiry` share one document: exact application, job, company and role, language, subject, greeting, body, owner conversation notes (employer context), closing, sign-off, signature from the master header, private selected evidence, and typed events. `appliedOn` comes from the tracker (never while "preparing") or the owner's entry; interview date and status (unknown, planned, attended) and a received reply are the owner's input only. A status of "interview" is never read as attended, and nothing infers a date, name, e-mail address, promise or decision.
2. **Deterministic DE/EN templates**, polite and non-pushy, with visible `[placeholders]` for unknown dates and the owner's own reasons. Personal number, title and credential claims rest only on the owner's selected evidence (not the vacancy); naming the company and role is allowed; conversation notes are checked for invented promises, decisions, deadlines and pressure; attachment and sent claims block "reviewed". Unverified owner edits stay visibly unverified. A hard-disabled semantic proposal contract with adversarial fixtures; no live route.
3. **Korean UI** (`src/web/Communication.tsx`, page 서류 작성): choose application, type and language; known record facts and missing items; owner-entered events and recipient; editable preview; provenance and limits; explicit review; clean text copy and `.txt` download (acknowledgement needed for leftover placeholders). A locally computed follow-up date suggestion (known date plus an owner interval of 3 to 60 days) is explicitly a suggestion, never stored, scheduled or sent. Keyboard operable, no horizontal overflow at 375 px.
4. **Persistence** (migration 0016, `src/worker/communication.ts`, `communication-commands.ts`): `communication_save` (append-only, `expectedSeq` fence, re-validation on write). Tables `communication_versions` (composite FK to applications, cascade, three kinds) and `communication_version_facts` with abort-on-update and delete-version-with-fact triggers; in export, reset and backup. Versions go stale when the application, header, job review or profile changes. Application statuses, dates and facts are never changed.

Verification (local, synthetic, Linux): see [the test report](docs/TEST_REPORT.md).

Limitations: wording is fixed templates plus the owner's own text, not translated or polished; checks are surface-token and phrase based and cannot judge tone or truth; interview and reply facts exist only in the saved draft because the tracker has no field for them; no mail, calendar or reminder integration by design; remote 0011 to 0016 need owner approval.

Next: S7 Career Atlas; S8 live evaluation only with explicit approval. S4 durable plan and semantic document generation remain pending.

## Milestone 6K — S7 Career Atlas (branch `feature/career-atlas`, issue #55)

No migration, graph database, remote resource, real data, paid or live call, model, key or external send. Migrations 0011 to 0016 stay local/test only (remote unapproved).

S6.4 final record (gate for this issue): PR #54 merged; feature CI 48392833832 and 48392812789 and main CI 48394225445 passed. An earlier head (`608e02a`) failed on Windows only because a clipboard assertion in `y-application-communication.spec.ts` compared CRLF text; the failed test skipped cleanup and cascaded into the materials specs. Fixed in test only (`0b94be4`), no product change. S6.3 PM fix `623cf56` was merged in PR #52 with main CI 48387157922 green. S6.4 limits are unchanged (template wording, surface-token checks, interview and reply facts only in the saved draft, no mail or calendar).

Delivered:
1. **Computed, versioned view model** (`src/shared/atlas.ts`, `atlas-v1`): nodes (fact, skill, requirement, gap, unknown, job, family, action, application) and typed edges (`evidences`, `connects`, `requires`, `in_family`, `next_step`, `prepares`) with stable ids, status `owner_reviewed` / `hypothesis` / `structural` and a history of stale, invalid and rejected links. Built only from stored records and existing pure functions (`assess`, `sampleEntries`, `buildConnections`, `checkConnection`, `buildGrowthPlan` preview). Nothing is written. A node never claims competence; unknown is not a gap; role potential is not vacancy readiness; a family with fewer than five distinct eligible vacancies shows examples only, no percentage or fit ranking. Hard limits (40 facts, 30 jobs, 12 requirements per job) with explicit truncation and empty counts.
2. **Exploration**: forward and backward walks; filters for fact, family, job, skill, relation and search; "규칙 가설도 보기" and "이력 보기" toggles; hidden counts are always shown.
3. **Korean text-first UI** (`src/web/Atlas.tsx`, page 커리어 지도): grouped lists with arrow-key navigation, focus moves to the detail panel, edges with why, limitation and basis, buttons that only open existing sections (공고 연구, 경력 노트, 성장 탐색, 지원 관리). 375 px has no horizontal overflow; state is never color-only.
4. **Visual prototype, synthetic only**: an SVG path map is rendered only with `?atlas-prototype=synthetic` (`ATLAS_VISUAL_REAL_DATA=false`). Every drawn node is a focusable button with a text label. Screenshots: `docs/atlas-prototype/atlas-prototype-desktop.png` and `atlas-prototype-mobile.png`. **Owner visual approval is pending**; the visual layer stays off for real data.

Verification (local, synthetic, Linux): see [the test report](docs/TEST_REPORT.md).

Limitations: `forwardView` in `connections.ts` still lists duplicate vacancies per family without deduplication (not changed; the Atlas uses `sampleEntries`); the map shows one selected path, not the whole graph; no layout engine; rule hypotheses are not evidence until the owner reviews them; Windows and Ubuntu CI are read on the PR.

Next: S8 readiness audit (no live call under this issue); S9 private release later. S4 durable plan and semantic document generation remain pending.

## D1 — Product-wide Design & UX Sprint (branch `feature/design-ux-sprint`, issue #57)

Started from main after PR #56 (Career Atlas) was merged by the owner's instruction and main was pulled. No migration, schema, endpoint, dependency, remote resource, live or paid call, real data or deployment. **Owner visual signoff is a separate gate and is not given.**

Delivered:
1. Reproducible current-state capture (`tests/capture/design-audit.spec.ts`, `npm run capture:design`, `DESIGN_PHASE=before|after`): synthetic fixtures, 11 pages, empty and populated, 1440/1024/390/375 px, unreachable-workspace error; screenshots in `docs/design-audit/before` and `after` (non-Daily pages keep 1440 and 375).
2. `docs/DESIGN_UX_AUDIT.md`: coverage and what was not measured, 10 prioritized findings with screenshot references, design direction, journeys, prototype description, accessibility results, unresolved owner decisions, review checklist, D2 checklist and revised sequence.
3. Bounded prototype: journey-stage navigation (시작/탐색/지원/관리) with all pages and names unchanged, smaller wordmark, reserved status line, Daily "다음 한 걸음" (one computed next step from the owner's records) and a first-use list from real counts.
4. `tests/journey/y-design-shell.spec.ts` (4).

Limitations: only Daily, 공고 연구 and 서류 작성 were reviewed in detail; other pages were captured and overflow-checked only. Desktop navigation uses two rows. The 375 px navigation is taller than before. Fonts remain system fonts. Screen reader, 200% zoom, high-contrast and real-device checks were not done. Real-data Atlas visual layer remains disabled.

Next: owner visual review of `docs/design-audit/after`, then D2 roll-out, then S8 (live validation, separate approval) and S9.

## D1 revision — senior design review of PR #58 (branch `feature/design-ux-sprint`, 2026-12-10)

The review rejected the first prototype (uniform beige, heavy rules, ~440 px mobile navigation, long safety paragraphs, every studio exposed). This revision replaces the visual direction; owner visual signoff is still open and nothing is merged or deployed. No migration, schema, endpoint, dependency, remote resource, live or paid call or real data.

Delivered: (1) two synthetic explorations, A structured workspace and B editorial discovery, each with Today, Explore job detail with evidence panel, Application Studio and an Atlas path concept at 1440×900 and 375×812, plus trade-offs, a recommendation (A) and three owner decisions in `docs/design-explorations/`; (2) the recommended shell and Today in the real app: five destinations (오늘, 나의 경험, 탐색, 성장, 지원) with a rail on desktop and a bottom bar with sub-menu on mobile, semantic tokens, local SVG icons, rebuilt Today (one CTA, real records only, progress only from records, secondary briefing status), clearer first-use and error states; every page, action and state kept; (3) DESIGN_SPEC sections 8–9 (tokens, states, recipes, responsive and copy rules, route matrix) and DESIGN_UX_AUDIT section 11; (4) real-app screenshots in `docs/design-revision/` from `tests/capture/design-revision.spec.ts`.

Verified locally (Linux, synthetic): typecheck, lint, 783 unit tests passed, build, foundation e2e 7 passed, journal e2e 48 passed (contrast audit lowest rendered text ratio 6.28:1; journeys now navigate through `tests/support/nav.ts` because the mobile layout needs two taps). Not verified: GitHub Actions on this push, screen reader, Windows high contrast, real 200 % zoom and real devices, dialog focus (no dialogs added).

Limitations: other pages inherit the new tokens but keep long single-column forms; 서류 작성 still stacks five studios; Connections still sit on the 성장 탐색 page; the Atlas visual layer remains off for real data. Next: owner visual decision on the three open questions in `docs/design-explorations/README.md`, then bounded D2 changes.

## D1 revision 2 — PM review of PR #58 (2026-12-10)

Fixed the five CI failures (one print regression: heading font and an "fi" ligature split "Profil" in the ATS PDF; four cascades from a left-over master header, HEADER_EXISTS 409), reproduced locally first, no test weakened; added `afterEach` isolation to the two specs. Tightened Today (hero + record-based dot path, quiet empty areas, single limits line, briefing status as a footer, underlined mobile sub-menu), re-rendered `docs/design-revision/`, and added `docs/design-explorations/SCREENSHOT_INDEX.md`. Details: [TEST_REPORT.md](docs/TEST_REPORT.md), [DESIGN_UX_AUDIT.md](docs/DESIGN_UX_AUDIT.md) section 12.

Verified locally: typecheck, eslint, 783 unit tests, build, foundation 7, journal 48. Not verified: GitHub Actions on the new head, Windows, screen reader, real devices. Nothing merged or deployed; owner visual signoff still pending. Next: owner decisions in `docs/design-explorations/README.md`, then D2.

## D1 design reset — design lab (PR #58, 2026-12-10)

The owner rejected 87bc8cd's visual direction (CI repairs kept). Added a standalone synthetic design lab, `docs/design-lab/`: three art directions on one shared dataset, interactive in-browser mocks, 1440×900 and 390×844 renders, rationale and tokens. Production UI, tests and data are untouched. See [the visual index](docs/design-lab/SCREENSHOT_INDEX.md) and DESIGN_UX_AUDIT section 13. Next: owner picks a direction, then bounded D2 slices. Not done: typeface evidence, accessibility checks with assistive technology, real-device checks.

Design lab follow-up (PR #58): fixed Atlas label/edge overlap and the tall mobile lab bar, and added a Career studio Application view (document editor with provenance, live German A4 preview, unsupported-claim warning). Synthetic only; no production files, migrations or live calls changed. Re-rendered with `scripts/capture-design-lab.mjs` (28 shots, no overflow, no console errors). Not verified: screen reader, real devices, CI on this head. Next: owner picks a direction.

Canvas refinement (design lab only, PR #58): calmer palette tokens, motion tokens (press 120ms, hover 240ms, entrance 520ms), button/row/nav/graph micro-interactions, sticky header, scroll and focus kept on in-page state changes, tablet layout fix. Production app untouched. Verified: no overflow at 390/820/1024/1440, no console errors, click/keyboard flow checked in Chromium. Not verified: real devices, screen reader, CI on this head. Next: owner feedback, then port Canvas to the app in bounded slices.

## D1.2 — lavender-indigo identity reset (issue #59, PR #58, owner signoff pending)

The journal look is retired for the new direction. `docs/design-lab/v2/` is a synthetic, static, dependency-free prototype of one unified system and three screens: Today (one insight, one next action, an Evidence → Skill → Requirement path, small actions with real progress), Career Atlas (selectable nodes, focused paths, status filters, zoom/fit/pan, keyboard arrows, text list alternative, context drawer/sheet with source, why and limitation, explicit confirmation of hypotheses) and Application Studio (one document at a time, evidence-gated items, confirmed-evidence sentence suggestions with explicit confirmation, live German A4 preview, posting/evidence drawer, mobile edit/preview tabs). Open `docs/design-lab/v2/index.html` directly (`?data=empty` for empty states). Screens: [index](docs/design-lab/v2/SCREENSHOT_INDEX.md). Decision: [DECISIONS.md](DECISIONS.md); tokens: [DESIGN_SPEC §10](docs/DESIGN_SPEC.md). Production UI, routes, data and security are unchanged; no migration, no remote resource, no deploy.

Verified locally (Linux, pre-installed Chromium via a temporary uncommitted config): `npm run typecheck` clean, `npm run lint` clean, `npx vitest run` 783 passed 2 skipped, `npm run build` ok, `npm run db:migrate:local` ok, Playwright foundation 7 + new `tests/e2e/design-lab-v2.spec.ts` 29 = 36 passed, journal 48 passed. Not verified: Windows, GitHub Actions on this commit (read on the PR), screen readers, real devices, 200% zoom, motion video (no encoder here; time-stamped frames instead). Next: owner visual signoff, then D2 production rollout in bounded slices.

## D2.0 Phase A — Quiet Intelligence refinement (issue #60, PR #58, owner signoff pending)

Lab only (`docs/design-lab/v2`, one test file, docs). Removed the saturated purple gradient hero, ambient wash and gradient logo; cool neutral canvas with dusty indigo #635C9E for primary action/selection/focus; hypothesis moved to slate blue; Today mobile hero shortened (436px, next action above the tab bar, safety note kept); Atlas and Studio neutralised. Before/after screenshots in `docs/design-lab/v2/SCREENSHOT_INDEX.md`. Details and contrast numbers: `docs/DESIGN_UX_AUDIT.md` §11.

Verified locally (Linux, pre-installed Chromium via a temporary uncommitted config): `npm run typecheck` clean, `npx eslint` on changed files clean, `npx vitest run` 783 passed 2 skipped, `npm run build` ok, `design-lab-v2.spec.ts` 30 passed. Not run locally: full `npm run test:e2e`, Windows/Ubuntu CI on the new head, screen reader, real devices. No migration, remote resource, live call, deployment or merge.

Next: owner reviews the revised screenshots; only after explicit approval start Phase B (production tokens, shared components, shell/Today; no real-data Atlas).

## D2.0 Phase B — production foundation (issue #60, PR #58)

Owner said "2단계 시행" after Phase A. Production tokens (`src/web/styles.css`) moved to Quiet Intelligence, legacy forest/moss names aliased to the accent, sans display type, mist next-step panel on Today; shell structure, 11 routes in five destinations, status lines, privacy notes, print output and data contracts unchanged. One test expectation updated for the new accent token (`tests/journey/contrast.spec.ts`); `tests/capture/design-audit.spec.ts` gained a `phase-b` output folder. Screenshots: `docs/design-audit/phase-b/`. Details: `docs/DESIGN_UX_AUDIT.md` §12.

Verified locally (Linux): typecheck, eslint, build, foundation e2e 37 passed, journey e2e 48 passed. Not verified: CI on the new head, screen reader, real devices. No migration, remote resource, live call, deployment or merge.

Next: owner visual review of the real app screenshots; then D2 slices (Explore and Atlas needs separate real-data authorization, Application Studio, My Story/Growth/Apply, final accessibility).

## D2.1 — Explore workspace and Career Atlas (issue #61, PR #58)

공고 연구 is now a list, add/search and detail workspace (one pane at a time below 960 px) with unsaved-edit confirmation, grouped requirements, a single next action and selection that survives navigation; 커리어 지도 got path rows, a nonmodal detail panel with Escape/back focus return, one filter disclosure and a reset button. No migration, API, schema, dependency, provider change, live call or real-data graph. Existing tests kept (three journey specs now open the add pane first via `showJobForm`; one contrast assertion was updated earlier for the new accent). New: `y-explore-workspace.spec.ts` (3), an Atlas test in `y-career-atlas.spec.ts`, capture `tests/capture/explore-d2.spec.ts`. Screenshots: `docs/design-audit/d2-1-explore/`. Details: `docs/DESIGN_UX_AUDIT.md` §13, results in `docs/TEST_REPORT.md`.

Next: owner review of the actual-app screenshots; D2.2 Application Studio; S8/S9 unchanged and separately approved.

## D2.2 — Application Studio (issue #62, PR #58)

서류 작성 is a one-studio-at-a-time workspace (picker, all studios stay mounted). The CV and cover-letter studio has a live A4 preview that renders the same component as the printable document, an explicit draft/saved/reviewed/stale status chip, unsaved-change confirmation when type, language, target or version changes, a context view, and a collapsible master record. No schema, endpoint, dependency, AI or live-request change; the ATS print path (`.print-doc`, Arial, no ligatures, pdf.js assertions) is untouched. Tests: new `y-application-studio.spec.ts` (4), existing studio specs now select their studio first via `showStudio`, one CV spec opens the master disclosure and the context view. Capture `tests/capture/studio-d2.spec.ts`, screenshots `docs/design-audit/d2-2-studio/`. Details: `docs/DESIGN_UX_AUDIT.md` §14, results in `docs/TEST_REPORT.md`.

Next: owner review of the actual-app screenshots; D2.3 My Story and Identity UX; S8/S9 unchanged and separately approved.

## UI polish v3 — softer, Apple-like control layer (owner feedback 2026-12-11, branch `feature/ui-polish-apple`)

Owner feedback: the app still looked like an old, flat government site (inputs, buttons); lavender is fine; wanted an Apple-like finish. CSS only (`src/web/styles.css`, "Polish v3" section), no layout, route, data or dependency change: slightly more lavender accent `#6558b0` (5.9:1 with white), system font stack led by SF/-apple-system, 12 px field radius with inset shadow and a soft focus glow plus outline, custom select arrow (inline data URI, no asset), layered gradient primary buttons with gentle hover lift and press, white quiet buttons, frosted rail, soft ambient background, softly rounded and shadowed rows, hero and disclosure panels, disabled states that no longer wash out the page. Field borders stay at 3:1. Text-style buttons keep their link look. The contrast spec's hard-coded checkbox accent was updated to the new token (a token change, not a weaker assertion); the lowest rendered text ratio is 5.1:1.

Verified locally (Linux): typecheck, lint, 783 unit tests, build, foundation 7, journal 56 pass. Not verified: CI on this branch, screen reader, real devices. Visual approval of the new look is pending.

## Long forms shortened (owner option 3, 2026-12-11, branch `feature/long-forms-structure`)

Structure-only changes, no data, command, route or dependency change. 공고 연구: the German job search is a disclosure that is open only while no job is saved; the duplicate "검토할 공고" selector is visually hidden on two-pane screens (960 px and wider) but stays in the accessibility tree and on one-pane screens; each requirement card leads with the quote and puts the requirement kind and the judgement side by side (640 px and wider). 서류 작성: the document builder controls sit in one row. The synthetic 1440 px research page is about 18% shorter (2,893 px to about 2,360 px). Verified locally: typecheck, lint, 783 unit tests, build, Playwright journal 56 pass. Not verified: CI on this branch, screen reader, real devices. Still long: the master record form and the first-use empty forms; busy state still dims fields while a request runs.
