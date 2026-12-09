# REROOT — Data schema and ownership
v0.1 · D1/SQLite logical schema; implement incrementally through migrations

## Implemented journal storage
The tables below this implementation note describe the target schema. The implemented migrations through `0008_scheduled_briefings.sql` are authoritative for the local journal.

| Current table | Stored information |
|---|---|
| users, journal_changes | Access membership and per-owner revision sequence. A trigger enforces consecutive revisions in the same transaction as each write. |
| career_facts, interview_turns | Confirmed typed facts, source excerpts and preference strengths. Answers and skips persist separately from facts. |
| career_insights | Per-owner strengths and preliminary directions referencing profile IDs. Editing a fact recomputes deterministic insights. |
| opportunities | Per-owner source snapshot, collection time, canonicalized content fingerprint, quoted requirements, evidence-linked reviews, constraints, profile hash, disposition and latest feedback. Exact duplicate snapshots are unique within each owner. |
| ai_usage | Request ID, owner, UTC time, task and prompt revision, model, price revision, reservation, reconciled estimated charge, input, cached input and output tokens. A null actual charge retains the reservation. Eligible validated outputs are cached per owner and input digest. |
| applications | One private tracker record per owner and opportunity. Status, dates, next action, notes and timestamps. Composite foreign key to the owner's opportunity. |
| application_drafts | One private draft per owner, application, document type (CV or letter) and language (German or English). Contains editable text (up to 16,000 characters), up to six unique evidence IDs, local review status, scaffold version, saved profile hash and revision, saved job review revision and timestamp. Composite foreign key to the owner's application, with cascade on deletion. |

Validated JSON aggregates keep the first journal transaction compact. Cross-record evidence references are validated against the authenticated owner's profile on write. A changed profile hash marks older reviews for re-evaluation. Feedback currently retains the latest note. Shared licensed listings, append-only feedback history, exports and administrative reconciliation are later work.

The journal revision trigger also protects draft writes and deletions. Migration 0005 marks fact writes in `journal_changes` and stores a new review's journal revision in its opportunity JSON. The latest profile edit revision catches edits that restore a profile to a previous hash. Existing jobs and profiles use revision zero as their migration baseline and still require a matching profile hash and saved review. A draft whose basis changed is returned as a stale draft with its original text. A stale or missing job review blocks generating an evidence-backed scaffold and marking a draft reviewed. The Worker accepts draft evidence IDs only from current, positive requirement reviews linked to confirmed owner facts. An owner may save manual text with no selected evidence.

### Growth Navigation

Migration 0006 adds `growth_scope` and `learning_tasks`. Both reference `opportunities(user_id,id)` with composite foreign keys and cascade on deletion. The selected-sample flag and up to 120 exact requirement label decisions live in one row per owner and job. Labels use a fixed vocabulary, and a label write requires a current review and a quote from the stored job.

A learning task has a server-issued ID, one exact job requirement quote, a known skill, editable title, purpose, estimated minutes, deliverable and completion note. Its content records local status, the template version and the profile and review revisions. The owner/job/quote/skill key prevents duplicate tasks for the same reference. Only a current gap or evidence-backed partial requirement can seed a task. Later source changes flag the task as stale while preserving its status and text. Completion writes to the task and the journal revision. The profile's existing confirmation form remains the entry point for recording facts.

Scope and task writes use the journal's atomic revision check. The count and suggestions are computed from the current snapshot and stay out of storage.

### Manual briefings

Migration 0007 adds `briefing_runs`, `briefing_checkpoints` and `briefing_archive`. Runs have server-issued UUIDs and a unique owner, manual kind and retry key. A partial unique owner index covers queued and running rows. State, checkpoint, failure code and lease fields have SQL constraints. Runs pin the journal revision, profile hash and revision, analysis version and Berlin day. Checkpoints and archive rows use composite owner/run foreign keys and cascade with their run.

Checkpoints and archive rows store bounded validated summaries. They contain owned references, counts, timing categories and dates. Original CV text, vacancy bodies, application notes, task deliverables and provider data stay in their original records. When journal data changes, an archived result retains its recorded values and is labeled stale. The UI can resolve current job labels and review links when the referenced records are still available. Contents that are no longer pinned, such as a rewritten application action, are omitted from stale results.

Deleting a completed archive purges its checkpoint payloads in the same transaction. The compact completed run and retry key remain so a replay cannot recreate the result. The authenticated owner can page through the archive. Production backup retention remains a release decision.

### Berlin-local briefing schedules

Migration 0008 adds one private schedule row per owner. The row contains opt-in flags, a Berlin `HH:mm` wall-clock time, up to four explicitly confirmed search terms with a combined 120-character limit, and an optional location up to 80 characters. Schedule saves use the existing journal revision transaction. Search terms originate in the schedule form.

An optional `scheduled_day` on a briefing run distinguishes a scheduled attempt from existing manual retry rows. Its value equals the pinned Berlin day. The partial unique index on owner and scheduled day retains the day's idempotency even if the owner deletes the archive. The existing active-owner index still covers both entry points. Old manual runs, checkpoints and archives survive the migration without a rewrite.

The scheduled planning checkpoint adds bounded provider states, including permission and configuration blockers. Archives retain these states and zero live calls. Provider listings, raw search results, metadata snippets and credential-bearing requests are absent from this path.

## Target schema conventions

UUID text primary keys (server generated), UTC ISO timestamps, explicit foreign keys/indexes, integer micro-USD for budget, version counters for mutable profiles. All user-private rows have non-null user_id and owner-scoped repository methods; use composite foreign keys `(user_id,id)` for private relationships, not just application checks. Global jobs may be visible only under source license. No client-controlled owner IDs. Use transactions/atomic D1 batch where supported. JSON fields are validated by versioned Zod schemas; do not make all data an unstructured conversation blob.

## Identity and private memory
| Table | Core columns and invariants |
|---|---|
| users | id, auth_issuer, auth_subject, email(optional), timezone, created_at; unique issuer+subject |
| profiles | user_id PK, version, goals_json, summary, updated_at |
| experiences | id, user_id, type, title, organization, dates, description, verification_state |
| skills | id, user_id, label, canonical_key, level, status (proposed/confirmed/rejected), updated_at; unique owner+key |
| skill_evidence | id, user_id, skill_id, experience_id, excerpt, explanation, confirmed_at; owner-scoped FK |
| preferences | id, user_id, key, value_json, strength (must/prefer/exclude), confirmed_at, version |
| profile_proposals | id, user_id, base_version, payload_json, status, created_at |
| feedback | id, user_id, job_id, action, reason, created_at; append-only until deletion request |

Evidence is a user-provided statement or document excerpt, not an independently verified professional credential. User confirmation distinguishes assertions from model inference. A language level is self-reported unless a credential is explicitly recorded. Profile edits invalidate affected matches and drafts.

## Market data
| Table | Core columns and invariants |
|---|---|
| sources | id, name, policy_version, attribution, retention_rule, commercial_status, enabled |
| jobs | id, visibility (shared/private), owner_id nullable only for shared, title, company, location, employment_type, language, canonical_url, status, posted_at nullable, first_seen, last_seen, last_verified, description_text if permitted, content_hash |
| job_sources | id, job_id, source_id, external_id, source_url, fetched_at, status, snapshot_hash; unique source+external_id scoped as required |
| job_requirements | id, job_id, snapshot_hash, normalized_skill, requirement_type, quote, evidence_offset, language, extractor_version |
| occupation_taxonomy | id, scheme, concept_uri, label, locale, version; optional ESCO |

Statuses: candidate/unverified, active_observed, closed_observed, unknown. 403/429/timeouts become unknown, never closed. Canonicalization removes known tracking parameters only; preserve identifiers. Cross-source merge only with high confidence (employer/title/location/requisition or canonical URL); retain source alternatives and allow correction. Never merge merely by title. Manual pasted jobs private by default. Access to shared or private jobs checked in every join. Source removal and retention deletion propagate derived caches per policy.

## User-specific results and execution
| Table | Core columns and invariants |
|---|---|
| job_matches | id, user_id, job_id, profile_version, snapshot_hash, config_version, fit_band, score nullable, evidence_json, created_at; unique owner/job/version tuple |
| growth_tasks | id, user_id, title, skill_key, evidence_job_ids_json, action, status, priority, updated_at |
| applications | Implemented in `migrations/0004_applications.sql`: id (server UUID), user_id, job_id, status (preparing, applied, interview, offer, rejected, withdrawn; owner-reported), applied_on and due_on (nullable Berlin calendar dates `YYYY-MM-DD`), next_action (<=500), notes (<=2000), created_at, updated_at. `UNIQUE(user_id,job_id)` and composite FK `(user_id,job_id)` to `opportunities(user_id,id)`. Independent of the job disposition. Removing a record leaves the job snapshot, review and facts. No history table. |
| application_drafts | id, user_id, application_id, profile_version, language, body, evidence_json, created_at |
| briefings | id, user_id, run_id, local_date, result_json, created_at; unique run_id |
| agent_runs | id, user_id, kind, idempotency_key, status, stage, pinned_profile_version, config_version, lease_until, error_code, timestamps; unique owner/kind/key |
| run_steps | id, run_id, stage, chunk_key, attempt, status, result_ref, timestamps; unique run/stage/chunk/attempt |
| usage_periods | user_id, month_utc, spent_microusd, reserved_microusd, hard_limit_microusd; composite PK; global app period tracked separately |
| usage_events | id, user_id, run_id, operation_id, provider, model, input/output/cached/reasoning usage as reported, tool_calls, pricing_version, reservation, actual_cost, state, created_at; unique operation_id |

Match evidence references both confirmed skill evidence IDs and specific job requirement IDs. If the underlying job snapshot or profile changes, display stale until re-analysis. Store timestamps for each observation and don't overwrite historical briefing meaning. One active run per user/kind guarded by an atomic lease (or a unique active key); recover expired leases. For usage reservations use conditional atomic updates and enforce both per-user and global cap before external requests. See SECURITY.

## Indexes and lifecycle
Indexes on user_id + updated_at, user_id + status, jobs status + last_seen, source external key, job match ranking per owner, application status, run idempotency and usage period. Test FK enforcement and D1 query plans. Implement owner export and cascade deletion; explicitly handle JSON references, R2 objects, cache and backups. No silent production migration. Keep schema diagram and actual migrations synchronized. Seed only fictitious users and clearly marked test jobs in local/test environments.

## Owner export and reset (Milestone 5B.1)
No migration. `src/worker/privacy.ts` lists every private table once.

| Table | Export | Reset |
|---|---|---|
| career_facts, interview_turns, opportunities, career_insights, applications, application_drafts, growth_scope, learning_tasks, briefing_runs, briefing_checkpoints, briefing_archive, briefing_schedules | yes (JSON columns decoded, `user_id` omitted) | deleted |
| ai_usage | yes, without `cache_key` | row kept; `result` (cached model output) set to null |
| journal_changes | yes (revision numbers) | kept; one revision is appended so stale clients are refused |
| users | no | kept (identity) |

A unit test compares this table with the migrated schema, so a later migration that adds a `user_id` table fails until the new table is classified. The export is a JSON object with `format`, `version`, `exportedAt`, `revision`, `notes` and `tables`. The reset response is the empty workspace. A reset never changes `reservation`, `actual`, token counts or held rows.

## Planned structures for the Career Intelligence slices (no migration in issue #28)
Planning only. The contracts are in [AGENT_SPEC.md](AGENT_SPEC.md) sections 7 to 9; each slice that needs a table writes its own migration, with owner approval, composite owner foreign keys and the existing revision and stale semantics. No graph database and no vector store.

| Planned table | Slice | Purpose and invariants |
|---|---|---|
| `evidence_status` columns on or beside `career_facts` | S1 | per-item status observed, interpretation, aspiration or unknown, with the verbatim source quote; existing facts are migrated as observed or explore by their current mode |
| `role_families`, `family_terms` | S2 | owner-scoped families, German and English terms with origin and confirmation; owner-editable |
| `requirement_observations` | S2 | `(user_id, job_id, quote)` references an existing job quote, plus kind, normalized skill key (owner-correctable) and family; never copies listing text beyond what is already stored |
| `connections`, `connection_facts` | S3 | the chain record of AGENT_SPEC section 8 with `(user_id, fact_id)` foreign keys to confirmed facts and a basis (profile key, profile revision, review revision) for stale detection |
| `growth_plan_items`, `growth_plan_resources` | S4 | targets and weekly tasks referencing requirement observations; resources with a source and who verified it |
| `master_entries` | S5 | structured role, education, language, certification and project entries with provenance and confirmed flag |
| `document_versions` | S5 and S6 | append-only versions of CV and letters per application, language and type, with citations and placeholders; the current `application_drafts` rows migrate as version 1 without loss |

Any new owner-private table must be added to `CONTENT_TABLES` in `src/worker/privacy.ts` (export and reset); the table-inventory test fails until it is classified. Export covers the new content; reset removes it and keeps the spend ledger.

## Proposed durable schema for S1 and S2 (for owner approval; no migration written)

One migration would cover identity review and market observations so export, reset and backup change once. Every table is owner-scoped with `user_id` first in the primary key and composite foreign keys that include `user_id`. All tables go into `CONTENT_TABLES` in `src/worker/privacy.ts`; the table-inventory test fails until they are classified.

| Table | Key | Content and invariants |
|---|---|---|
| `identity_reviews` | `(user_id, id)` | One reviewed identity item: status (observed, interpretation, aspiration, unknown), source reference (fact or turn ID), verbatim quote, cited fact IDs, skill key, decision (confirmed, corrected, rejected), resulting `fact_id` with FK `(user_id, fact_id)` to `career_facts` (nullable; removing the fact is restricted while a review points to it), profile key and profile revision at decision time, created at. Persists rejections so they do not reappear. |
| `market_role_families` | `(user_id, id)` | Stable ID, owner-edited name, relation (current, target, adjacent, exploratory), concept keys, created and updated revision. |
| `market_terms` | `(user_id, family_id, text)` | FK `(user_id, family_id)` to `market_role_families` with cascade; language, origin (owner, rule, model, fixture), confirmed flag. Length and count bounds enforced by the application and a CHECK on length. |
| `market_observations` | `(user_id, family_id, job_id, quote)` | FKs `(user_id, family_id)` and `(user_id, job_id)` to `opportunities`; the quote must equal a stored requirement line, so it stores no listing text beyond what the job already holds. Kind, category, skill key and label (owner-correctable), origin, confirmed flag, review revision of the job at observation time (stale when it differs), updated revision. |
| `market_sample_jobs` | `(user_id, family_id, job_id)` | The owner's chosen sample; the summary stays computed, never stored, so a count cannot go stale. |

Freshness: an observation or review is stale when the profile key, profile revision or the job's review revision differs; stale rows keep their text and are excluded from counts. Deletion policy: reset removes all five tables with the other content tables; removing a job removes its observations and sample rows; a fact that an identity review points to cannot be removed until the review is archived (restrict). Export includes all five tables as content; backup and restore pick them up through the same table list, and the restore verification checks the new foreign keys. Provider terms: no listing text beyond the owner's already stored lines is added.

## Implemented: migration 0009 (issue #34)

Owner approval (issue #34, AskUserQuestion answer "로컬·테스트 범위만 승인"): one scoped migration, `0009_intelligence_memory.sql`, for exactly five private tables (`identity_reviews`, `market_role_families`, `market_terms`, `market_observations`, `market_sample_jobs`), applied to **local and test databases only**. It does NOT authorize a remote or production migration, deployment, live or paid model/provider calls, real owner data, or any other schema change.

The five proposed tables are implemented as proposed with these deviations: `market_terms` is keyed `(user_id, family_id, term_key)` (normalized text) and `market_observations` stores `ignored` plus `job_review_revision`; `identity_reviews` adds `slot`, `decision` (confirmed, corrected, rejected), `source_hash`, `profile_key`, `profile_revision`; a rejection has no `fact_id`; a confirmed or corrected review has an FK to its fact with ON DELETE CASCADE; an `AFTER DELETE ON career_facts` trigger removes reviews that cite the removed fact. Family names are unique per owner, case-insensitive. Raw model output has no column. Export, reset and backup cover all five tables.

**Update, PM review follow-up:** Scope unchanged: local/test databases only, the same five private tables; no remote migration, deployment, live or paid call. `identity_reviews.content` carries `evidence: [{factId, hash}]` (at most 6); `slot` appends `#<fingerprint of the sorted evidence set>` (still within its 60-character limit). Migration 0010 replaces the fact-removal trigger so that deleting any cited fact deletes the review. `market_observations.job_review_revision` is set by the server from the submitted, verified pin; an unchanged saved stale label keeps its old value.

**Update, issue #36:** Migration approval record (issue #36): migration 0010 (trigger replacement only; no new table or column) had been merged in PR #37 before this issue asked for separate approval. The owner was asked and **retroactively approved 0010 for local/test databases only** ("0010을 로컬·테스트 범위로 소급 승인"). Remote or production application remains unapproved. **This issue adds no migration.** Reads derive `trust` from existing columns and `content.evidence`. `identity_reviews` rows are never rewritten except by the owner-driven revalidate command (slot, content, source hash, version, profile pin).

## Implemented: migration 0011 (issue #41), S3 durable connection decisions

Owner approval: migration 0011 is approved for **local and test databases only**. It does not authorize a remote or production migration. 0009 and 0010 are unchanged.

Three owner-scoped tables, all keyed with `user_id` and server-issued IDs:

| Table | Key | Content |
|---|---|---|
| `connection_reviews` | `(user_id, id)`, unique logical identity `(user_id, key)` | The owner's decision (`confirmed`, `corrected`, `rejected`), origin, target kind (job or family), skill key, relation, strength, profile key/revision, validated JSON `content` (the owner's final version) and `proposal` (lineage of what was proposed), created and updated revision. Bounded by CHECKs. |
| `connection_facts` | `(user_id, connection_id, fact_id)` | Composite FKs to `connection_reviews` and `career_facts`, both ON DELETE CASCADE. |
| `connection_targets` | `(user_id, connection_id, job_id, quote)` | The exact stored job lines (one for a job target, up to 24 for a family target). Composite FKs to `connection_reviews` and `opportunities`, ON DELETE CASCADE. |

Two triggers remove the review itself when a cascade removed one of its link rows, so deleting any cited fact or job removes the decision. Only the owner's decision is stored; proposals are recomputed on every read and write, and a stored decision counts only while `checkConnection` (connection-v2) passes against current records (stale state is computed on read, never cached). Zero-evidence `unknown` and `gap` decisions are stored but never returned by `trustedConnections`. The three tables are in `CONTENT_TABLES`, the owner export, reset and backup/restore manifest.

Validator audit (issue #43): a family target must cite only jobs that currently count as one distinct vacancy of the saved sample. A repeated posting or any copy outside the deduplicated sample is `FAMILY_MISMATCH` (stale, text kept). Before this fix a stored family decision kept validating after a newer copy of the same vacancy displaced the cited job.

## S4 growth plan (issue #43): no migration

`GrowthPlan` v2 (`growth-plan-v2`, rules `growth-plan-rules-1`) is computed from `career_facts`, `jobs`, `market_*` and trusted `connection_reviews` at read time. Nothing new is stored and the existing `learning_tasks` rows are untouched. Time budget, effort overrides, owner-provided resource links and the accepted plan are browser-session state. If a durable plan, history or resource table is wanted it needs a separate local/test proposal and explicit owner approval; none is written.

## Implemented: migration 0012 (issue #45), S5 CV Studio

Owner approval: migration 0012 is approved for **local and test databases only**. It does not authorize a remote or production migration. 0009 to 0011 and `application_drafts` are unchanged and keep working.

| Table | Key | Content |
|---|---|---|
| `master_entries` | `(user_id, id)` | One structured entry: kind (`header`, `employment`, `education`, `project`, `language`, `qualification`, `skill`), validated JSON `content` (exact title, employer, institution, level, date precision year or year-month, `present`, or null for unknown), created and updated revision. Bounded by CHECKs; no raw uploaded CV is stored. |
| `master_entry_facts` | `(user_id, entry_id, fact_id)` | Ordered link (position 0 to 7) to the confirmed facts that become CV bullets. Composite FKs to `master_entries` and `career_facts`, both ON DELETE CASCADE; deleting a fact removes only the link and the entry stays. |
| `document_versions` | `(user_id, id)`, unique `(user_id, scope, language, document_type, variant, seq)` | One append-only version of a CV or cover letter: application (nullable for a generic CV, composite FK to `applications` ON DELETE CASCADE), `scope` (the application id or `generic`, because SQLite treats NULLs as distinct), language, type, variant (generic or tailored), seq, review status (`draft`, `reviewed`), validated JSON `content` (at most 60000 characters) and a JSON `basis` pinning profile key and revision, the entry revisions used and the job review revision. A BEFORE UPDATE trigger aborts any update: a change is a new version. |
| `document_version_facts` | `(user_id, version_id, fact_id)` | The facts a version cites. Composite FKs with cascade; a trigger deletes the version when a cited fact is deleted, so deleted private text does not survive in a document. |

Staleness is computed on read, never stored: a version is `stale` (text kept) when the profile, a pinned master entry or the job review changed, and `invalid` only when its structure no longer matches although no pinned record changed. A version is exportable only when reviewed and current. All four tables are in `CONTENT_TABLES`, the owner export, reset and the backup manifest. Deleting an application removes its versions; generic versions stay.

## Implemented: migration 0013 (issue #47), S6.1 application materials

Owner approval: migration 0013 is approved for **local and test databases only**. It does not authorize a remote or production migration. 0012 and `application_drafts` are unchanged; no existing kind is coerced.

| Table | Key | Content |
|---|---|---|
| `material_versions` | `(user_id, id)`, unique `(user_id, application_id, language, kind, seq)` | One append-only version of a motivation letter (`motivation_letter`) or application email (`application_email`): required application (composite FK to `applications`, cascade), language, `seq`, review status (`draft`/`reviewed`), validated JSON `content` (at most 40000 characters) and a `basis` pin. A BEFORE UPDATE trigger aborts edits. |
| `material_version_facts` | `(user_id, version_id, fact_id)` | The confirmed facts a version cites. Composite FKs with cascade; a trigger deletes the version when a cited fact is deleted, so deleted private text does not survive. |

Staleness is computed on read: `stale` (text kept) when the profile, the header, a cited master entry or the job review changed, with a structural reason appended; `invalid` only when nothing explains a mismatch. Attachment status is computed on read and is not stored. Both tables are in `CONTENT_TABLES` (export, reset) and the backup manifest counts and relationship checks.

## Implemented: migration 0014 (issue #49), S6.2 profile and portfolio

Owner approval: migration 0014 is approved for **local and test databases only**. It does not authorize a remote or production migration. 0012, 0013 and existing tables are unchanged.

| Table | Key | Content |
|---|---|---|
| `profile_versions` | `(user_id, id)`, unique `(user_id, scope, language, kind, seq)` | One append-only version of a LinkedIn draft, Xing draft or portfolio case study. `scope` is `general`, a saved market family id, or `case:<subject>:<family or general>`. Validated JSON `content` (at most 60000 characters) and a `basis` pin. A BEFORE UPDATE trigger aborts edits. |
| `profile_version_facts` | `(user_id, version_id, fact_id)` | The confirmed facts a version cites. Composite FKs with cascade; a trigger deletes the version when a cited fact is deleted. |

Master entries and market families are referenced inside the document and pinned in `basis` (entry and family revisions); freshness is computed on read: `stale` (text kept) when the profile, header, a used entry or the family changed, `invalid` only when nothing explains a mismatch. Both tables are in `CONTENT_TABLES` and the backup manifest.

## Implemented: migration 0015 (issue #51), S6.3 interview intelligence

Owner approval: migration 0015 is approved for **local and test databases only**. It does not authorize a remote or production migration. 0012 to 0014 and existing tables are unchanged.

| Table | Key | Notes |
|---|---|---|
| `interview_versions` | `(user_id, id)`; unique `(user_id, application_id, language, question_id, seq)` | Append-only STAR answers (abort-on-update trigger). Composite FK `(user_id, application_id)` to `applications` with cascade. `kind` is `star_answer`; `content` is a JSON object up to 40000 characters; `basis` pins profile key and revision, job review revision and question id. |
| `interview_version_facts` | `(user_id, version_id, fact_id)` | The confirmed facts a version cites. Composite FKs with cascade; deleting a cited fact deletes the version. |

The question set is computed from current records and never stored. Versions are re-validated on write and on read; a changed profile, review or requirement marks a version stale or invalid.

## Implemented: migration 0016 (issue #53), S6.4 application communication

Owner approval: migration 0016 is approved for **local and test databases only**. It does not authorize a remote or production migration. 0012 to 0015 and existing tables are unchanged.

| Table | Key | Notes |
|---|---|---|
| `communication_versions` | `(user_id, id)`; unique `(user_id, application_id, language, kind, seq)` | Append-only drafts (abort-on-update trigger). Composite FK `(user_id, application_id)` to `applications` with cascade. `kind` is `application_follow_up`, `interview_thank_you` or `status_inquiry`; `content` is a JSON object up to 40000 characters including the owner-stated events and recipient; `basis` pins profile key and revision, job review revision, application status and date, and the sender header. |
| `communication_version_facts` | `(user_id, version_id, fact_id)` | The confirmed facts a version cites as evidence. Composite FKs with cascade; deleting a cited fact deletes the version. |

Versions are re-validated on write and on read; a changed application, header, review or profile marks a version stale or invalid.
