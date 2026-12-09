# REROOT — Architecture
v0.1 · Cloudflare Workers Paid · modular monolith

## 1. Decisions
Use React + Vite + TypeScript strict, Cloudflare Vite plugin, Hono API, Cloudflare Workers static assets, D1 + Drizzle migrations, Zod, OpenAI Responses API, Vitest and Playwright. React Router and TanStack Query when needed. Tailwind + custom CSS or CSS variables (one styling strategy). Radix primitives for complex accessible interactions. SVG for Atlas first; React Flow/Motion only if they solve a concrete requirement. No Streamlit, Next.js SSR, Python backend, separate vector DB or agent framework initially. R2 optional for documents only; start with extracted CV text to avoid unnecessary PII storage. GitHub private repo and CI after local smoke passes.

Cloudflare official React/Vite guide supports SPA + API Worker. Workflows provides durable step retries; use it for longer jobs, not synchronous UI handlers. Cron schedules are UTC, so gate each run by configured Europe/Berlin local date/time and idempotency key (DST-safe). D1/R2/Workflow EU jurisdiction where supported; verify actual settings before storing private data. Not a guarantee of GDPR compliance.

## 2. Data flow
```
Browser (React) -> Access -> Worker /api -> auth middleware -> services
                                             | -> repositories -> D1
                                             | -> workflow start -> Workflows
Cron (UTC) -> due-user dispatcher ------------+        |-> job connectors
                                                       |-> normalize/verify
                                                       |-> budgeted AI gateway
                                                       |-> D1 results
Browser polls /api/runs/:id; loads persisted briefing when ready.
```
Public market data and user-private data are logically separated, not necessarily different databases. Shared source content is allowed only if its license permits; otherwise scope it to an owner or retain minimal permitted link metadata. No raw CV in workflow parameters: pass internal IDs and load minimal context inside steps. Each run pins profile version and config version for reproducibility.

## 3. Suggested repository layout
```
AGENTS.md
README.md
docs/
src/web/{pages,components,styles,api}/
src/worker/{index,auth,routes}/
src/core/{identity,discovery,matching,growth,applications,feedback}/
src/connectors/{types,manual,arbeitnow,web-search}/
src/infra/{db,ai,budget,workflows}/
src/shared/{schemas,types}/
migrations/
tests/{unit,integration,e2e,eval,fixtures}/
wrangler.jsonc
```
Use platform scaffold conventions if different; record changes. Avoid premature abstraction. Provider/model identifiers are configuration, not hardcoded guesses. Pin working package versions via lockfile. Use current official CLI instructions and Node LTS supported by chosen tools.

## 4. API surface (initial contract)
All private endpoints derive actor identity from verified auth. Validate request and response schemas. Error envelope `{code,message,requestId,retryable}`; never expose stack/secrets.

| Method / route | Intent |
|---|---|
| GET /api/health | authenticated minimal runtime status |
| GET/PATCH /api/profile | load/update profile with version check |
| POST /api/profile/interview | return proposed evidence/skills, no silent writes |
| POST /api/profile/confirm | confirm selected proposals |
| POST /api/jobs/manual | validate and store user-pasted job |
| GET /api/jobs | cursor pagination, filters |
| GET /api/jobs/:id | allowed job + user-specific match |
| POST /api/jobs/:id/analyze | start bounded analysis (202/run ID if async) |
| POST /api/runs | start authorized discovery; idempotency key |
| GET /api/runs/:id | owned status, progress, errors |
| GET /api/briefings | latest/archive |
| POST /api/feedback | record explicit preference feedback |
| GET /api/growth | evidence-backed gaps/tasks |
| PATCH /api/growth/:id | mark task complete |
| POST /api/applications | save application record |
| PATCH /api/applications/:id | owner updates status |
| POST /api/applications/:id/draft | grounded draft, no send |
| GET /api/usage | spend, reservations, remaining cap |
| GET /api/settings | user config |
| PATCH /api/settings | validated preferences and lower budget settings |
Private reads use Cache-Control: no-store; only non-sensitive assets are publicly cacheable. API routing must run auth middleware before private responses; SPA fallback must never turn API 404 into HTML 200. No cross-origin access unless necessary and explicitly allowed.

## 5. Job connectors
Interface `discover(query,cursor,limits) -> normalized candidates + nextCursor + sourceStatus` and `verify(candidate) -> observed status + evidence`. Manual input first, Arbeitnow official feed after terms review, then web search and optional Adzuna/Greenhouse/Lever after testing and licensing. A provider returning no data is not equivalent to failure. Track freshness, pagination, rate limits, source-specific retention, attribution, commercialAllowed state. Search snippets are candidate leads, not verified job facts. No LinkedIn/StepStone login scraping. ESCO is an optional occupational taxonomy, not live vacancies or proof of demand.

## 6. Workflows and recovery
Create run row with unique `(user_id, kind, idempotency_key)`. Workflow stages: plan → collect → normalize → verify/filter → rank → growth → persist briefing. Checkpoint IDs in DB; chunk external calls and bound iterations. Retry safe reads on transient 429/5xx/network, respect Retry-After, jitter, max 2 retries by default. No retry on invalid credentials or unsupported access. AI retries must pass budget and avoid double side effects. One active discovery per user; lease with expiry and recovery. Each stage writes idempotently; keep previous good briefing on partial failure. Status queued/running/partial/succeeded/failed/budget_blocked. UI can retry failed stages or start a fresh run intentionally. Never mark failed providers successful.

### Milestone 3B.1 implementation

`GET /api/journal/briefing?page=N` reads owned run status and archived briefings. `POST /api/journal/briefing` starts with a client retry key, resumes an owned run or deletes an archive with explicit confirmation. Both routes use the journal's Access identity and same-origin mutation checks.

The manual runner plans, reads a pinned journal snapshot, calculates the existing shortlist, collects application and learning references, then publishes the archive. One transactional D1 batch writes each checkpoint and advances progress. A 30-second renewable lease and a partial unique index allow one active run per owner. The lease token, previous checkpoint and current journal revision fence every commit. An expired lease can be claimed by an explicit resume. Retrying a failed stage begins after the last saved checkpoint. Finalization writes the archive, final checkpoint and completed run state in one batch.

The default development and build configuration uses the request-driven D1 runner. An isolated loopback configuration can dispatch the same runner through a locally simulated Cloudflare Workflow. The Workflow receives internal owner and run IDs and returns run ID and state. D1 owns the checkpoints in both modes. The local Workflow step has zero automatic retries. The binding is absent from the default build. [Cloudflare Workflows local development](https://developers.cloudflare.com/workflows/build/local-development/) · [Workers API](https://developers.cloudflare.com/workflows/build/workers-api/)

### Milestone 3B.2 local scheduling

An owner starts with scheduling and discovery disabled. After opt-in, the dispatcher takes a UTC instant and evaluates it against the first eligible Berlin instant for that calendar day. A spring-forward gap uses the first valid minute after the gap. A repeated autumn time uses its first occurrence and stays due through the remaining local day. The owner and scheduled day have a unique D1 index. A simulated tick checks only the current day. It skips missed days and leaves failed runs available for an explicit same-day retry. An expired earlier-day lease is retired, while an earlier-day run still holding a live lease may finish.

The scheduled path reuses the manual runner's fenced checkpoints and owner-wide active-run index. A collision with an active manual run leaves the day unclaimed so a later tick can start it. The loopback-only simulation action runs one owner at a time. It uses D1 directly in both local configurations. No production timer or remote binding is configured.

Schedule edits use the journal's expected revision, including opt-out. An edit fences unfinished work pinned to the older revision, and opt-out prevents future starts. Previously completed archives remain readable and indicate stale inputs. A queued or interrupted run can be resumed on its scheduled day with the existing lease contract.

### Scheduled discovery permissions reviewed 2026-12-08

| Source | Published policy and limits | Scheduled decision |
|---|---|---|
| Arbeitnow | The free endpoint requires no API key. The official example asks clients to avoid abuse and link back. It shows a rate-limit header of 3 without a documented interval or guaranteed quota. Site terms describe personal, non-commercial transitory use and restrictions on copying and retention. Commercial API use requires contacting the provider. [API announcement](https://www.arbeitnow.com/blog/job-board-api) · [Linked API documentation](https://documenter.getpostman.com/view/18545278/UVJbJdKh) · [Site terms](https://www.arbeitnow.com/terms) | Block live scheduling and retention until permitted scope, rate, attribution and retention are confirmed. |
| Adzuna | API terms permit personal job search and require attribution for published listings. The free tier is for evaluation, with changeable limits shown per account. The terms also require removing acquired data from site pages at termination. Commercial use has separate trial and licence conditions. [API terms](https://developer.adzuna.com/docs/terms_of_service) · [API overview](https://developer.adzuna.com/overview) | Block live scheduling and retention until the proposed use and limits are confirmed in addition to the owner's approval. |

The schedule form accepts only explicitly reviewed query terms and an optional location from the owner. The scheduled checkpoint uses independent source states for disabled, unconfigured and unapproved sources. Injected offline probes run at most once per source with a one-second deadline in tests. No live adapter is wired to the scheduler. Archives carry only the states and a zero live-call count. A future adapter must preserve the existing bounded provider calls, attribution and permitted retention, and wait for owner approval. Paid work also needs the existing budget ledger. Manual search remains available through its existing route.

## 7. Deployment and platform checks
Local dev with simulated D1 bindings, nonpersonal fixtures; separate private staging and production resources. Worker secrets via Wrangler, `.dev.vars` ignored. Configure custom hostname behind Access, disable or protect alternate workers.dev/preview routes, check anonymous HTTP denial before uploading personal data. Apply migrations after backup. Deployment requires owner approval. Cloudflare plan already Paid per owner; account, domain, remaining quota and service bindings unverified. Confirm current pricing/limits and test actual endpoints.

## Implemented journal slice, 2026-12-07

React sends same-origin JSON commands to Hono. The API resolves the Access subject to a D1 user, reads an owner-scoped snapshot, validates a command and commits it with an expected revision. The browser never supplies the owner ID. Source URLs are links opened by the reader. The Worker fetches only fixed provider endpoints.

| Route | Responsibility |
|---|---|
| GET /api/journal | Load profile facts, interview history, interpretations, opportunity reviews and personal spend. |
| POST /api/journal | Confirm, edit or remove a fact, answer or skip a question, record a job snapshot, review or change its disposition. |
| POST /api/journal/discover | Fetch one bounded Arbeitnow page. Normalize and filter locally to keep search terms private. Return source links and collection time. |
| POST /api/journal/ai | Validate one explicitly requested task, reserve spend, call Responses, validate and reconcile. An insight write checks the original journal revision. |

Profiles and pasted jobs are private D1 data. Provider leads are transient. Source verification remains manual. PDF.js extracts text locally and the UI sends only the selected text for an explicit AI request. The journal uses the same service and contracts in local development and production. Only the identity source changes in explicit loopback development mode. Browser journeys run against a fresh locally migrated D1 directory.

## 8. Official references checked 2026-12-04

- https://developers.cloudflare.com/workers/framework-guides/web-apps/react/
- https://developers.cloudflare.com/workers/vite-plugin/tutorial/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/workers/configuration/cron-triggers/
- https://developers.cloudflare.com/workflows/build/sleeping-and-retrying/
- https://developers.cloudflare.com/workflows/reference/data-location/
- https://developers.openai.com/api/reference/responses/overview
- https://developers.openai.com/api/docs/guides/tools-web-search
- https://developers.openai.com/api/docs/pricing
- https://www.arbeitnow.com/blog/job-board-api ; https://www.arbeitnow.com/terms
- https://developer.adzuna.com/overview ; https://developer.adzuna.com/docs/terms_of_service
- https://esco.ec.europa.eu/en/use-esco/use-esco-services-api
Documentation reviewed, not integration tested. Check access JWT guidance, D1/R2 residency, Hono/Drizzle compatibility and provider terms at implementation.

## 9. Planned module boundaries for the Career Intelligence slices
No code or migration is added by issue #28. When the slices start, keep the existing modular monolith: pure, tested logic in `src/shared` (probe planning, evidence status rules, connection validation, navigation views, growth ordering, document assembly and citation checks), D1 access and the budget-guarded model gateway in `src/worker`, and React views in `src/web`. Model tasks reuse `src/worker/ai.ts` (strict schema, reservation, reconciliation, `store: false`) with new versioned prompts. Document export is client-side print and PDF so no document text is sent to a service; a server-side renderer is not planned and would need its own privacy review. See [AGENT_SPEC.md](AGENT_SPEC.md) sections 7 to 9 and [IMPLEMENTATION_AUDIT.md](IMPLEMENTATION_AUDIT.md).
