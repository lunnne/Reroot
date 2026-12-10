# REROOT — Development roadmap

## Part I — Foundation milestones (history)
v0.2 · 2026-12-09 · realigned (issue #28). Milestones 0–5B below are the original foundation plan and are kept as history; the plan that governs new work is **Part II**.

The owner wants to start job searching immediately and is willing to spend longer on stability. Target first useful vertical slice by Day 2–3, not 14 days of waiting. Day numbers are development days, not promises or challenge deadlines. Keep a working build at every milestone. No features marked done without validation.

## Milestone 0 — Day 1: foundation
- Review these specs; agree unresolved assumptions. Create private repo (owner approval), scaffold React/Vite Worker with current official CLI and Hono. Configure strict TS, lint/test scripts, env example, gitignore, local D1 migrations, basic auth boundary and nonpersonal fixture.
- Implement real minimal editorial shell and `/api/health`; build and local smoke. Check Cloudflare resources/Access domain, OpenAI project credentials and provider terms; no secrets in chat. Verify actual model access and pricing; implement initial budget guard before any paid call.
- If possible, add manual real job text input and deterministic validation. Do not block on external credentials. Deploy only after explicit approval and auth tests. Deliver local working app, status, commands and blockers.

## Milestone 1 — Days 2–3: useful vertical slice
- Editable career profile, verified experience/skill evidence, simple interview proposals; manual pasted job, requirement extraction, grounded match, save/dismiss, source status and cost logging.
- Establish atomic budget reservations and reconciliation before enabling paid extraction or matching. Prove the manual path before adding automated discovery.
- Exit: actual owner can analyze a real job, inspect evidence, open original and save it; result persists after reload; tests run. Begin using it to apply manually.

## Milestone 2 — Days 4–6: search and application
The first Arbeitnow page adapter was brought forward into Milestone 1 at the owner's request. Start the next phase with real-job acceptance and labeled examples. Broader discovery and application tracking remain in this milestone.
- Evaluate a licensed connector (Arbeitnow candidate) for bilingual discovery, deduplication and a real shortlist. Add further sources only if licensing permits and measured coverage improves. Implement verification states, versioned ranking, hard filters, feedback and application tracker/draft.
- Exit: source errors disclosed, no invented jobs, useful shortlist measured against first labeled examples, actual application workflow tested.

## Milestone 3 — Days 7–9: growth and scheduled operation
- Aggregate skill gaps with denominator; concrete language/technical tasks; confirmable preference proposals. Implement Workflow checkpoint/retry, local-day scheduling, one active run, usage reservations and daily briefing archive.
- Exit: scheduled and manual run work; failure/retry/budget tests pass. No automatic external submissions.

## Milestone 4 — Days 10–11: design and exploration
- Refine editorial page layouts and mobile, accessible controls, empty/error states. Basic Career Atlas only if search quality stable; otherwise defer. UI owner review with screenshots and real data.
- Exit: useful workflow is easy to navigate, design not generic, mobile tests pass.

## Milestone 5 — Days 12–14+: evaluation and private release
- Build golden dataset, compare baseline and model versions, tune; test auth/isolation, cost concurrency, backups, recovery, export/delete; document known limits.
- Keep using daily for at least 7 days; extend timeline if release gates fail. Private deploy after approval and anonymous denial checks. Tag v1.0 only after required gates pass. No open signup.

## Day 1 decision register
| Decision | Status |
|---|---|
| Cloudflare Workers Paid | owner confirmed subscription; actual account bindings/quota not checked |
| React/Vite/TypeScript/Hono, D1, Workflows | proposed architecture, verify compatibility locally |
| Korean UI, German/English postings | proposed from previous discussions |
| Berlin/Germany first market | proposed default; owner confirms exact search conditions |
| $20/month target, $30 cap | proposed/agreed planning range; configure exact limits before API use |
| Design tokens / editorial Atlas | proposed, owner visual approval pending |
| Job provider / model choice | not finalized; terms and empirical quality tests first |
| Existing repository / domain | unknown; no repo or Cloudflare changes made |

## Future beta gates
Invite only, isolated data and tested access, cost telemetry, provider permission for multi-user and commercial use, privacy/legal assessment, support process and clear terms. No billing or public release until explicitly approved. Reassess D1 capacity and data portability using actual load, not speculative microservices.

## Part II — Realigned plan: Career Intelligence and Application Studio
Source of truth for scope: [PRODUCT_SPEC.md](PRODUCT_SPEC.md). Where things stand today: [IMPLEMENTATION_AUDIT.md](IMPLEMENTATION_AUDIT.md). The foundation (Milestones 0–5B.1) is reusable and finished as infrastructure. It is **not** the product: the owner cannot yet get a finished CV, a market-grounded role comparison or a development roadmap from it. The slices below deliver that, in thin vertical steps. Each slice is independently testable, keeps a working build, and ends with a report in the repository's usual form (PROGRESS, DECISIONS, TEST_REPORT).

### Rules for every slice
- Offline first: contracts, validators, fixtures and deterministic tests before any model call. Semantic quality is judged separately by humans ([EVALUATION.md](EVALUATION.md) section 7).
- No migration, live call, new provider, credential, deployment or remote resource without the owner's explicit approval for that step. Live model use begins only with the smoke protocol (at most 2 synthetic requests, USD 0.50), then a separate owner-approved evaluation.
- Safety gates are unchanged: owner scope on every row, owner confirmation before anything becomes a fact or leaves the app, source uncertainty labelled, budget guard on every call, no fabricated metrics, credentials, titles or dates.
- Issue #1 stays open until a real job matched against real confirmed evidence is evaluated with live AI and billing confirmed.
- Reprioritization is allowed (see "Ordering and exceptions").

### Slices
| Slice | Delivers | Depends on | Acceptance (offline unless stated) |
|---|---|---|---|
| **S1 Deep Identity Intelligence** (F16, F02) | `EvidenceProbe` and `IdentityProposal` contracts; a deterministic probe planner that asks about a missing situation, action, outcome, tool, language or constraint instead of a fixed question list; four-way evidence status in the journal; validators; strict schema and prompt (disabled live) | existing journal | (1) a proposal item with status *observed* is rejected unless its quote is found verbatim; (2) *interpretation* needs a confirmed fact and is labelled a suggestion; (3) *aspiration* never counts as evidence in any match or draft; (4) *unknown* yields a follow-up question and never a claim; (5) a sensitive-attribute mention is rejected; (6) invented metrics, titles or credentials are rejected; (7) on the three fictional cross-domain cases the fixture answers are accepted or rejected exactly as written; (8) the owner can confirm, correct or reject each item and the original quote stays visible; (9) unconfirmed items never reach factual draft text |
| **S2 Market requirement and role intelligence** (F17, F03, F04) | `RoleFamily`, `RequirementObservation` and sample statistics; owner-correctable skill and role keys; a bilingual and adjacent-term plan the owner confirms before any search; sample coverage and limits shown everywhere | S1 for terms from confirmed identity (manual terms work without it) | (1) every statistic shows distinct-job denominator, numerator and date range; (2) fewer than 5 distinct jobs shows examples only; (3) duplicates do not inflate counts; (4) no live provider call without the existing permission gates; (5) German and English phrasings of the same requirement map to one key and the owner can correct the mapping; (6) role-level patterns and single vacancies are shown separately; (7) nothing implies real-time freshness; (8) provider terms for retention are respected (links and minimal metadata where required) |
| **S3 Semantic connection and navigation** (F18, F19, F20, F05) | `Connection` rows; rule baseline plus validated model proposals; forward and backward navigation views side by side | S1, S2 | (1) validator rejects foreign or unconfirmed fact IDs, quotes not in the stored job, `gap` without contrary evidence, `direct` against an unknown mandatory item, and a selling point that adds a number, date, title or credential; (2) an unknown mandatory condition is never shown as met; (3) a connection turns stale, with its text kept, when profile, review or job changes; (4) forward view never shows role potential as vacancy readiness; (5) backward view for an owner-chosen role lists requirements with denominators and confirmed gaps; (6) both views are usable at once and apply-now items stay visible while a plan exists; (7) the rule baseline alone still works with no model |
| **S4 Targeted growth plan** (F21, F07) | `GrowthPlan` v2: weekly tasks, visible priority inputs, demonstration tasks, owner-verified resources, apply-while-learning list | S3 (needs gaps from the backward view); the current manual task feature remains | (1) priority is a documented, adjustable sort with every input shown; (2) every task cites the requirement observations it serves; (3) a resource appears only with a source the owner can open and marks who verified it; no invented course; (4) completing a task adds no competence by itself; (5) the plan updates and flags stale items when evidence, preferences or the sample change; (6) feasibility and effort are owner-editable |
| **S5 CV and cover-letter vertical slice** (F22, F23, F24, F09) | `MasterRecord` (structured entries with provenance); full structured, editable CV per application and language with live preview, why-panel, per-application versions; cover letter; ATS-friendly single-column print and selectable-text PDF export | confirmed facts exist today, so S5 can start before S3 (see exceptions); better after S3 | (1) titles, employers and dates equal the master record exactly; (2) every bullet cites a confirmed fact; (3) an added number, percentage, credential or level is rejected; (4) a translation may not raise scope or seniority; (5) missing information is an explicit placeholder; (6) the exported PDF text is selectable and extracts in reading order in one column; (7) the clean export contains no provenance markup; (8) versions are append-only and reopenable; (9) a tailored CV differs from the generic CV by evidence selection and ordering, with the reason shown; (10) the owner edits freely and review status is explicit; (11) nothing is sent or submitted; (12) the existing scaffold drafts keep working or migrate without loss |
| **S6 Remaining application materials** (F25, F13) | motivation letter, application email, LinkedIn or Xing text, portfolio guidance, interview questions and STAR preparation, follow-up and thank-you drafts, each as its own small issue | S5 | same citation and placeholder rules per artifact; STAR answers use confirmed evidence only and mark gaps as gaps; no artifact is sent |
| **S7 Career Atlas** (F12) | accessible exploration of evidence, skills, roles, gaps and next actions with a text equivalent first, a visual layer only after S3 data is useful | S3 and S4 with real data | every node has a keyboard-reachable text equivalent; the owner reviews screenshots; no ornamental graph |
| **S8 Integrated real-owner evaluation** | smoke run (needs the owner's written approval), then the real-data evaluation in [EVALUATION.md](EVALUATION.md) sections 7–9, then at least 7 days of use | S1–S5 at minimum | measured results with sample counts and dates; failures tune or block as defined there; closes issue #1 only if its own criteria are met |
| **S9 Private staging and release** | the gates in [PRIVATE_STAGING_CHECKLIST.md](PRIVATE_STAGING_CHECKLIST.md) and [FIRST_USE_CHECKLIST.md](FIRST_USE_CHECKLIST.md) | S8 and explicit owner approval | hosted Access verified on staging, backup restore rehearsed, owner visual approval; no public release |

Ongoing agent work (C8: briefing, schedule, feedback) continues to ride on the existing manual and local-simulated implementation. The production scheduler and external automatic discovery stay inactive until the owner authorizes them separately; S6 and S7 do not need them.

### Ordering and exceptions
The default order is S1 → S2 → S3 → S4 → S5 → S6 → S7 → S8 → S9. S8's smoke step can happen at any time the owner approves it. The owner may reprioritize when real application usefulness matters more than exploration: **S5 can be pulled forward** as "S5-lite", a CV and letter built from the existing confirmed facts and a minimal master record, because the facts and job requirements it needs already exist; S1 to S4 then improve the inputs. Pulling a slice forward never waives its acceptance criteria or the safety rules above. No public release before S8 and S9.

### Recommended next issue
**S1: Deep Identity Intelligence, offline contracts and validators.** It has no migration risk beyond a small journal addition the owner approves, makes no live call, directly attacks the largest gap between the promise and the current implementation (the interview is a fixed Korean question list and the skill detection is keyword-based), and every later slice consumes its output. If the owner needs a usable application sooner, start with S5-lite instead.

## S1 status (Milestone 6B, 2026-12-09)

**Delivered offline:** criteria 2 to 6 and 8 for the contracts, validators, planner, owner confirm path and UI, with tests; criterion 7 as a mechanical contract test on five synthetic cases. **Partial:** criterion 1 is met for the mechanical check only; criterion 9 holds because only confirmed `fact` rows reach drafts, and an aspiration is stored as `explore`. **Pending, needs the owner:** persistence of four-way status and rejections (a schema proposal is in PROGRESS.md), and live semantic quality (needs the owner-approved smoke and human evaluation). Next recommended: S2, or S5-lite if an application is needed sooner.

## S2 status (Milestone 6C, 2026-12-09)

**Delivered offline:** criteria 1 to 4 and 7, 8 as a computation and preview (distinct counts with denominator and date range, examples only under five jobs, role-level and single-vacancy views separate, nothing implies freshness, no new provider call), plus the bilingual term mapping and owner correction in a session-local preview. **Partial:** criterion 5 (equivalent German and English wording maps to one key for the twelve catalog concepts; owner correction is not persisted). **Pending, needs the owner:** durable role families, observations and terms (one migration, together with `identity_reviews`; proposal in DATA_SCHEMA.md), and live semantic extraction quality. Next recommended: the approved persistence slice, then S3.

**Delivered (issue #34):** the approved persistence slice for S1 and S2 (migration 0009, local/test only), with export, reset, backup/restore and a reload journey. Remaining: owner approval before applying 0009 remotely; S3 next.

**S3 status (issue #39):** delivered offline as a computed preview: criteria 1 to 4, 6 (side-by-side, simple apply-while-learning list) and 7; criterion 3 is evaluated on read (stale, text kept); criterion 5 uses sample denominators and the owner's own gap marks. **Pending:** durable connection review (needs approval of the proposed tables), live semantic quality, real-owner check. Next: S4.

**S3.1 status (issue #41, PR #42):** durable owner decisions delivered with migration 0011 (local/test only, owner-approved), connection-v2 validation, export/reset/backup. Remote application still needs owner approval; live semantic quality and the real-owner check remain.

**S4 status (issue #43):** delivered offline as a computed, session-editable preview (`growth-plan-v2`): criteria 1 (documented sort, inputs shown), 2 (every item cites exact lines with review pins), 3 (only owner-provided links, status labelled owner-provided or owner-verified, none created), 4 (completion adds no competence), 5 (staleness reported against an accepted snapshot, which is never rewritten) and 6 (effort estimate and owner override, weekly capacity). **Pending, needs the owner:** durable plan, history and resources (no migration proposed or written), real-owner usefulness check, live semantic quality. Next: S5.

**S5 status (issue #45):** delivered offline with persistence for local/test (migration 0012, owner-approved for local/test only): criteria 1 (titles, employers, dates equal the master record, enforced by the validator), 2 (every fact line is a confirmed fact verbatim), 3 (an added number, title word or credential is refused for review), 4 (translation changes headings and the word for present only), 5 (missing information is a visible placeholder), 6 and 7 (PDF text is selectable, one column, reading order, no provenance, checked on a Chromium PDF), 8 (versions are append-only and reopenable), 9 (tailored differs by selection and order, reason shown), 10 and 11 (free editing with explicit review, nothing is sent), 12 (existing drafts keep working). **Pending:** fluent translation, semantic generation, remote 0012, real-owner check. Next: S6.

## S6.1 status (Milestone 6G, 2026-12-09)

Motivation letter and application email per saved application are implemented offline with migration 0013 (local and test approval only). Semantic drafting is a prepared, hard-disabled contract. Remaining S6 artifacts (interview preparation) and the S4 durable plan each need their own scope and approval. Legacy real-owner and live-evaluation gates are unchanged.

## S6.2 status (Milestone 6H, 2026-12-09)

General and target-family LinkedIn and Xing drafts and portfolio case studies are implemented offline with migration 0014 (local and test approval only). Semantic drafting is a hard-disabled contract. S6.3 (interview STAR, follow-up and thank-you), S7 Atlas and S8 live evaluation each need their own scope and approval.

## S6.3 status (Milestone 6I, 2026-12-09)

Interview preparation and STAR practice are implemented offline with migration 0015 (local and test approval only): computed DE/EN question plan, owner-written STAR answers with verbatim confirmed evidence, a transparent checklist, follow-ups, revisit list and clean notes. Semantic drafting is a hard-disabled contract. S6.4 (follow-up and thank-you email), S7 Atlas and S8 live evaluation each need their own scope and approval.

## S6.4 status (Milestone 6J, 2026-12-09)

Follow-up after an application, thank-you after an interview and a post-interview status inquiry are implemented offline with migration 0016 (local and test approval only). Nothing is sent, scheduled or notified. S7 Career Atlas, S8 live evaluation, the S4 durable plan and semantic document generation each need their own scope and approval.

## S7 status (Milestone 6K, 2026-12-09)

The Career Atlas is implemented offline as a computed, read-only view (no migration): text-first exploration of evidence, skills, requirements, gaps, unknowns, jobs, families, next actions and applications with forward and backward filters. A visual path map exists only as a synthetic prototype behind an explicit flag; the owner has not yet approved its screenshots, so real-data visuals stay off. Next: S8 readiness audit (no live call without approval), S9 private release later.

## D1 and D2 design sequence (issue #57, 2026-12-10)

D1 (audit, direction and a bounded shell and Daily prototype, see `docs/DESIGN_UX_AUDIT.md`) is delivered for owner visual review; approval is not given. Next: owner signoff, D2 roll-out page by page (checklist in the audit), then S8 live model and job-source validation and readiness audit and S9 private release, each under separate approval. Legacy real-owner and live-evaluation gates are unchanged.

## D2 progress (issue #61, 2026-12-10)
D2.0 tokens, shell and Today done in the app (owner visual approval pending). D2.1 Explore workspace and text-first Atlas implemented on PR #58 (see `docs/DESIGN_UX_AUDIT.md` section 13). Next D2.2 Application Studio (one document at a time, live preview, evidence context), then My Story, Growth and Apply, then final accessibility QA. Real-data Atlas graph, S8 and S9 remain separately gated.

D2.2 Application Studio implemented on PR #58 (issue #62; `docs/DESIGN_UX_AUDIT.md` section 14). Next D2.3 My Story and Identity UX, then Growth and Apply and a final design and accessibility QA. Real-data Atlas graph, S8 and S9 remain separately gated.
