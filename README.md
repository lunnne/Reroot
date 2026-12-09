# REROOT

## 챌린지 요약 (Put AI to Work)

**누구를 위한 에이전트인가요?**
독일에서 기존과 다른 분야로 커리어를 바꾸려는 이민자를 위한 커리어 네비게이션 에이전트입니다. 채용 공고를 찾아 주는 데서 끝나지 않고, 기존 경험에서 강점을 찾고 그 강점과 실제 공고의 요구사항을 연결해 줍니다. 강점과 추천은 사용자가 확인한 경험(근거)에만 기반하고, 없는 경험을 만들어 내지 않도록 설계했습니다.

**대신하는 업무**
- 이력서와 인터뷰 답변에서 강점(근거) 정리
- 여러 출처의 최신 공고 검색과 중복 제거
- 공고 요구사항과 내 근거 비교, 지원 가능한 후보 목록 정리
- 직접 지원한 공고의 진행 상황 기록

**지금 되는 것**
- 경력 근거 입력·수정, 이력서(PDF/TXT) 읽기, 이어서 할 수 있는 인터뷰
- Arbeitnow 공고 검색(최대 3페이지, 중복 제거), 선택형 Adzuna 연동, 출처별 결과 묶음
- 공고 요구사항별로 내 근거를 연결하는 리뷰와 근거 기반 "내 후보 목록"
- 직접 지원한 공고를 관리하는 "지원 관리" 페이지
- 단위 테스트와 로컬 브라우저 테스트 통과

**아직 안 되는 것**
- 실제 사용자 데이터로 추천 품질 평가 (진행 예정)
- 유료 AI 모델 연동의 실제 품질 검증
- 근거 기반 지원서 초안 작성, Growth Navigation(학습 방향 제안)
- 배포 (현재 로컬 실행만 지원)

REROOT is a private career navigation workspace for immigrants changing careers in Germany. The Korean interface preserves German and English source material. The first release is for one owner, with explicit ownership in the data model.

## Current milestone

Milestone 6F (issue #45) adds **서류 작성** (CV Studio): a structured master record (exact titles, employers, date precision, supporting confirmed facts), complete editable German or English CVs and cover letters per saved application, a generic and a tailored CV that differ only by evidence selection and order (with the reason shown), explicit owner review, append-only saved versions, and a clean single-column print output. Migration 0012 (`master_entries`, `master_entry_facts`, `document_versions`, `document_version_facts`) is owner-approved for **local and test databases only**; remote application needs separate approval. Existing application drafts keep working. Everything is rule-based and offline: no model, provider, key or external PDF service; text is the owner's own fact text and is not translated, so German or English documents need manual polishing. Known limitations: claim checks compare surface tokens only, the profile line and motivation are placeholders unless the owner has a matching confirmed fact, and live semantic quality and real-owner usefulness are unmeasured. See [PROGRESS](PROGRESS.md) Milestone 6F. Next: S6 (remaining application artifacts); durable S4 plan only with a separate approval.

Milestone 6G (issue #47) adds **지원 자료** under the same page: a per-application **application email** (subject, body, attachment checklist) and an optional **motivation letter**, in German or English, built from your confirmed facts and fixed templates. Your reasons, the contact name and the recipient e-mail are what you type; they are never inferred, and missing pieces stay `[placeholders]`. The page never sends mail and never attaches files: the checklist only lists what you attach yourself. Reviewed, current versions can be copied as plain text, downloaded as `.txt` or printed in one column. Migration 0013 (`material_versions`, `material_version_facts`) is owner-approved for **local and test databases only**. A semantic drafting contract exists but is hard-disabled (no model, key or cost). Limitations: no translation or polishing, surface-token claim checks only. See [PROGRESS](PROGRESS.md) Milestone 6G.

Milestone 6H (issue #49) adds **프로필·포트폴리오** under the same page: editable German or English **LinkedIn and Xing profile drafts** (general or for one of your saved target families) and **portfolio case studies**, built from your master record and confirmed facts. Titles, employers and dates are exact; headline, about text and case narrative are what you write, and missing pieces stay `[placeholders]`. Goals are shown apart from experience, connection hypotheses stay hypotheses, and the page never connects to, logs in to, scrapes, uploads to or publishes on any platform. Reviewed, current versions can be copied, downloaded as `.txt` or printed; private evidence and hypotheses are left out. Migration 0014 (`profile_versions`, `profile_version_facts`) is owner-approved for **local and test databases only**; semantic drafting is a hard-disabled contract. See [PROGRESS](PROGRESS.md) Milestone 6H.

Milestone 6I (issue #51) adds **면접 연습** under the same page: for a saved application it builds German or English practice questions from the real requirements, your confirmed evidence and your own review (gaps and unknowns kept apart, generic questions to ask the employer, no company facts, no promise a question will be asked), and a **STAR answer workspace** where you write the narrative and quote confirmed facts verbatim. A transparent checklist (not a score or readiness claim), follow-up prompts, a revisit list and clean notes are included; there is no microphone, recording or external service. Migration 0015 (`interview_versions`, `interview_version_facts`) is owner-approved for **local and test databases only**; semantic drafting is a hard-disabled contract. See [PROGRESS](PROGRESS.md) Milestone 6I.

Milestone 6J (issue #53) adds **후속·감사 메일** under the same page: German or English drafts for a follow-up after an application, a thank-you after an interview and a post-interview status inquiry. The application date comes from your tracker or your own entry; interview date, attendance and a received reply are only what you tell it (the "interview" status never counts as attended); recipient names and addresses are only what you type. Templates are polite, unknown facts stay `[placeholders]`, invented employer promises, pressure and attachment or sent claims block review, and personal claims rest only on evidence you select. A suggested follow-up date is computed from a known date plus your interval and is never scheduled or sent. Nothing is sent, scheduled or notified. Migration 0016 (`communication_versions`, `communication_version_facts`) is owner-approved for **local and test databases only**; semantic drafting is a hard-disabled contract. See [PROGRESS](PROGRESS.md) Milestone 6J.

Milestone 6C persistence (issue #34) stores identity review decisions and saved market role families (migration 0009, applied to local/test databases only; remote application needs the owner's approval); decisions survive reload, appear in export/reset/backup, and stale labels are excluded until revalidated.

Milestone 6C (issue #32) adds an offline Market Intelligence preview on the Growth page: role families with bilingual terms, a rule-based requirement normalizer the owner can correct, distinct-job sample counts (examples only below five jobs) and a bounded search-plan preview that never runs by itself. It uses no migration, provider call or paid call; corrections live only in the current visit, the semantic path is hard-disabled, and the rules are word matching, not understanding. See [PROGRESS](PROGRESS.md) Milestone 6C and the schema proposal in [DATA_SCHEMA](docs/DATA_SCHEMA.md). Next recommended issue: the approved persistence slice for identity and market data, then S3.

Milestone 6D (issue #39) adds "연결 탐색" on the Growth page: evidence-chain cards (your confirmed experience → skill → exact job quote → role → possible selling point) and side-by-side forward/backward views, all computed from stored data on each visit. No migration, provider call or paid call; confirm/edit/reject decisions last only for the current visit; the model path is hard-disabled and the rules are word overlap, not understanding. See [PROGRESS](PROGRESS.md) Milestone 6D for the durable-review table proposal that still needs approval.

Milestone 6B (issue #30) delivers the offline half of Deep Identity Intelligence: an adaptive question planner, a four-way evidence contract (fact, interpretation, aspiration, unknown) with exact-quote validation, and an owner confirm, correct and reject path on the Interview page. It uses no migration, no paid or live call and no credential; the AI path is hard-disabled and the rule-based candidates are keyword matches, not analysis. Known limitations: status and rejections are not persisted (a schema proposal awaits owner approval), the checks are mechanical, and live semantic quality is unmeasured. See [PROGRESS](PROGRESS.md) Milestone 6B. Next recommended issue: S2 market requirement and role intelligence, or S5-lite if an application is needed sooner.

Milestone 6A (issue #28) realigns the specification, roadmap and evaluation with the approved Career Intelligence and Application Studio direction. It changes documents only. Start with the [Korean product summary](docs/PRODUCT_SUMMARY_KO.md), then [PRODUCT_SPEC](docs/PRODUCT_SPEC.md), the [implementation gap audit](docs/IMPLEMENTATION_AUDIT.md) and [ROADMAP](docs/ROADMAP.md) Part II. Honest status: the foundation is solid, but a finished CV, market-grounded role intelligence, semantic connections, backward navigation and a growth roadmap do not exist yet. Next recommended issue: S1, Deep Identity Intelligence (offline contracts and validators).

Milestone 5B.1 (issue #26) prepares private release safety without deploying anything: Worker authentication and cross-owner tests, an owner-only JSON export and a guarded full reset of personal content (the spend ledger is kept), an offline backup and restore command (`npm run db:backup`, see [BACKUP_RESTORE.md](docs/BACKUP_RESTORE.md)), an enforceable smoke ceiling for the isolated live check, and a [private staging checklist](docs/PRIVATE_STAGING_CHECKLIST.md). Hosted Access, staging, live AI and real-data deletion are **not** verified or run. Next step: owner-approved AI smoke and real-job evaluation (5A.2), then staging only after explicit approval.

Milestone 4B (issue #22) prepares the first owner walkthrough: a Korean [quickstart](docs/OWNER_QUICKSTART.md), an offline owner-label evaluation command (`npm run eval:owner`, see [OWNER_EVALUATION.md](docs/OWNER_EVALUATION.md)), synthetic screenshot capture (`npm run capture:screens`, output in the ignored `private/screenshots/`), measured contrast and a [first-use checklist](docs/FIRST_USE_CHECKLIST.md). No real evaluation has been run. Next step: the owner labels 5-10 real listings and reviews the screenshots.

Milestone 4A (issue #20) adds the editorial "오늘의 브리핑" landing page and a shared visual system; it is awaiting owner visual review and changes no data behavior. Next step: owner review, then real-use evaluation.

The local career journal supports confirmed profile evidence, CV text and PDF input, a resumable interview, career directions and saved job reviews. The Arbeitnow connector reads a recent feed page on demand. A saved opportunity combines a user-provided job snapshot, source quotes, requirement decisions and evidence references. See [the Milestone 1 report](MILESTONE_1_REPORT.md) for what has been tested and the remaining acceptance checks.

## Development in Codex Desktop or Codex Cloud

Use Node.js 22.23.2 and npm 11.21.3. In Codex Desktop, open this folder and use the Windows shell. In Codex Cloud, connect the authorized private GitHub repository and configure its setup to use the Node version in `.node-version`. Both environments use the same commands from the repository root.

Use [lunnne/Reroot](https://github.com/lunnne/Reroot) as `origin` for every checkout. Confirm private visibility before publishing project commits. Start parallel work on separate branches from the same shared baseline. At handoff, record progress, decisions and test evidence in the milestone commit. Switch environments using the branch and commit published to the private remote.

For Codex Cloud, set the Linux environment setup command to `bash scripts/setup-cloud.sh`. The setup phase needs package network access and a Linux image with Chromium system dependencies or permission to install them. It installs the pinned npm toolchain, locked packages and Chromium. Run `npm run verify` in the task phase. Use empty Access settings and keep provider credentials out of build and test environments.

```sh
npm install --global npm@11.21.3
npm ci
npm run db:migrate:local
npm run dev:journal
```

Open [the local workspace](http://127.0.0.1:5173) on the machine running the server. In Cloud, use the task environment's browser or run the browser checks below. The server binds to loopback. Local D1 state is under `.wrangler/state` and is specific to the machine.

Use `dev:journal` on a trusted local machine for a single local development identity. Use synthetic data on shared machines and in Cloud tests. Keep the journal port private. The default `npm run dev` and the built Worker require a verified Cloudflare Access token and a provisioned membership. Git transfers code and migrations between environments. Private career records remain in each environment's D1 database.

To try the journal, confirm one CV excerpt in the profile, record an interview answer, and open the strengths library. Under job research, enter the title, an HTTPS source and the actual requirements on separate lines. Review mandatory conditions, select confirmed evidence for each supported requirement, save the review and the opportunity, then reload. Text PDFs are supported up to 5 MiB and 20 pages. For image-only PDFs or complex layouts paste reviewed text.

```sh
npx playwright install chromium
npm run verify
```

On Linux images that need Chromium system libraries, use `npx playwright install --with-deps chromium`. The browser tests start a dedicated Vite preview on port 4175. Run them with empty Access settings to exercise the default local boundary.

If the managed shell cannot stop the preview subprocess, start it separately with `npm run preview -- --port 4175` and set `REROOT_TEST_REUSE_SERVER=1` for the test command. Set `REROOT_TEST_PORT` when using a different preview port.

## Optional AI configuration

The manual journal requires no key. For an approved AI evaluation, put `OPENAI_API_KEY` and a single-line JSON `AI_POLICY` in the ignored local `.dev.vars`, then restart the server. Use environment-specific Worker secrets for a future approved private release. The policy requires a `default` object and accepts separate `cv`, `interview`, `insights` and `match` overrides with the same fields.

| Policy field | Value to supply |
|---|---|
| `model`, `contextTokens` | Exact project-accessible model ID and a context size (at most 272000) you are sure it supports. Requests that do not fit are refused before any reservation. Sample or placeholder values are rejected; see [AI readiness](docs/AI_READINESS.md). |
| `priceVersion`, `validUntil` | Operator's rate-sheet revision and UTC expiry in ISO 8601 format ending in Z. |
| `inputPerMillion`, `cachedInputPerMillion`, `outputPerMillion` | Integer micro-USD per million tokens for the selected model, billing tier and context. For example, USD 1 per million is represented by 1000000. Supply conservative rates covering every supported input length. |

Confirm model availability, supported structured output and current official prices before enabling the model. Choose reasoning models for interpretation and evaluate extraction accuracy before selecting a cheaper override. Keep one paid environment per dedicated provider project and ledger. Reservations assume standard text requests with no tools. For the isolated smoke database only, a top-level `"smoke": {"maxCalls": 2, "ceilingMicroUsd": 500000}` limits the whole database to that many requests and that total spend ([protocol](docs/AI_LIVE_SMOKE_PROTOCOL.md)). [OpenAI pricing](https://developers.openai.com/api/docs/pricing)

## Optional Adzuna Germany provider

Adzuna is off by default. The job search shows it as disabled until the Worker has both `ADZUNA_APP_ID` and `ADZUNA_APP_KEY`. For local evaluation, register yourself at developer.adzuna.com, then put the two values in the ignored `.dev.vars` (see `.dev.vars.example`) and restart the server. Never put them in Git, chat, screenshots or `VITE_*` variables. For a future private release, use `wrangler secret put ADZUNA_APP_ID` and `wrangler secret put ADZUNA_APP_KEY` for that environment.

Adzuna's documented authentication places the credentials in the request query string. The Worker therefore never logs or returns its request URL or error causes. One search makes one request for up to 25 results. Results are short snippets, and links go through Adzuna rather than the employer. Each result shows the required "Adzuna" attribution link. The documented permitted uses are personal job search and publishing Adzuna listings. Commercial use needs Adzuna's written agreement or licence, so keep the provider disabled for any commercial deployment until that is settled. Live behaviour is NOT VERIFIED until an authorized key is exercised once.

The search page can query all configured sources at once. It calls each provider at most once per click, shows results in separate provider groups without cross-provider re-ranking, and skips Adzuna without any request when it is not configured.

The Jobs page also has a private shortlist ("내 후보 목록") built only from jobs you recorded and reviewed. It never uses search results. Real evaluation inputs belong under the ignored `private/evaluation/`. See [the owner evaluation protocol](docs/OWNER_EVALUATION.md).

The "지원 관리" page tracks applications you record yourself. Open "지원서 준비" from a tracker entry to see the original requirements alongside the confirmed evidence you linked during the job review. Select evidence to build German or English CV bullets or a cover-letter scaffold. The scaffold preserves the evidence in its original language and marks places for you to translate or rewrite.

Save one editable draft per document type and language. Complete the personal checklist to mark it reviewed. Profile changes and job re-reviews make saved drafts stale while preserving their text. Copy or download the current text locally. Deleting a tracker entry also deletes its drafts and keeps the job review and career facts. Run `npm run db:migrate:local` to apply `0004_applications.sql` and `0005_application_drafts.sql`.

Preparation runs offline. Issue #1 still tracks real-owner use and live quality and billing checks.

Open "성장 탐색" to select private job snapshots with current reviews. Check source quotes and confirm or correct skill labels. Exact canonical vacancy links are counted once. Records without an identifiable link can still inform individual practice. Frequency contributes to priority at five or more distinct reviewed vacancies. The page shows the sample size, observation dates and exclusions.

Select an offline German, English, SQL, Python or Excel exercise, then edit, complete, reject or delete it. Completed work can be recorded separately through the profile's evidence confirmation form. Run `npm run db:migrate:local` for `0006_growth_navigation.sql`. The "커리어 브리핑" tab builds a bounded manual summary from the current journal. Completed results stay in the private archive, and a failed or interrupted run can resume from its last checkpoint. Journal edits make older results stale. Run `npm run db:migrate:local` for `0007_manual_briefings.sql`.

The default run uses D1 directly. Set `REROOT_LOCAL_BRIEFING_WORKFLOW=1` for the journal Playwright command to validate the isolated local Workflow binding with a fresh test database. The default Worker build uses its original Wrangler configuration. Apply migration `0008_scheduled_briefings.sql` with `npm run db:migrate:local` for Berlin-local scheduling. In "커리어 브리핑", opt in, choose a local hour and minute, save, then use "예약 실행 시뮬레이션" from the loopback journal. The control checks the current Berlin day and shares the manual runner's single active lease. Operational scheduling stays disabled. Optional search settings require owner confirmation. Live scheduled provider calls remain blocked while permission and retention are unresolved. [Scheduling contracts and provider review](docs/ARCHITECTURE.md#milestone-3b2-local-scheduling)

The next step is the owner's local walkthrough and real-job labelling, then controlled AI and provider evaluation.

## Repository layout

- `src/web` contains the Korean workspace, local PDF reader and editorial styles.
- `src/shared` contains journal contracts, evidence matching and recommendation rules.
- `src/worker` contains the API and Access verification.
- `migrations` contains versioned D1 SQL.
- `tests` covers JWT verification, SQLite repositories, provider boundaries, the built Worker and isolated local journal journeys. The journal suite uses the next port after the preview port.
- `.github/workflows/ci.yml` verifies Windows and Linux without cloud credentials or a deployment.
- `docs` contains the product specifications, milestone review, and test report.
- [PROGRESS.md](PROGRESS.md) tracks milestone outcomes, verification and outstanding work.
- [DECISIONS.md](DECISIONS.md) records accepted choices and their rationale.

## Access and release status

The checked-in configuration is local. It has a synthetic D1 ID, disables workers.dev and preview URLs, and defines no deployed route. A future private release requires separate D1 resources, an Access-protected hostname, issuer and application audience configuration, membership provisioning from verified claims, and anonymous/alternate-route denial checks. Keep local settings in the ignored `.dev.vars`; start with `.dev.vars.example`. Do not put keys or personal data in Git, chat, logs, or public assets.

The private GitHub workflow builds and tests without deployment. Private staging Access, live model output and provider billing remain release checks. The free Arbeitnow endpoint has been exercised separately.

Keep the tracked `.dev.vars.example` limited to setting names and empty values. Use an ignored `.dev.vars` for local Worker settings. Supply future staging and production provider keys through the corresponding Workers Secrets environment. Browser-exposed `VITE_*` variables must contain public values only.

## Codex kickoff prompt

Begin with AGENTS.md and all specifications under docs/. Follow the active milestone and record deviations. Start Milestone 1 with editable confirmed career evidence and a private pasted job. Validate and persist both before attempting a grounded, saved match. Require the budget guard before any paid call, with the $20 monthly target and $30 application AI cap. Keep the report in English in the repository and explain the plan and results in Korean to the owner.

See [the milestone review](docs/MILESTONE_0.md), [roadmap](docs/ROADMAP.md), and [test report](docs/TEST_REPORT.md).
