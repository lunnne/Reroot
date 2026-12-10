# Decision log

## Milestone 0

| Decision | Rationale |
|---|---|
| Use one owner-designated private GitHub repository for Desktop and Cloud | Both environments can start from an identifiable Git revision. Use separate branches for simultaneous work and integrate through the same repository. |
| Pin Node and npm, commit the lockfile and apply LF line endings to text | Installation and checkout behavior are reproducible on Windows and Linux. Use the same verification script on both platforms. |
| Keep generated bindings, local D1 state, browser artifacts and credentials outside Git | Each checkout can rebuild these locally. Build and test require no provider credentials. Keep live provider keys server-side in the target environment's secret store. |
| Let Playwright start and close Vite through its Node API | Browser checks can own the preview lifecycle without operating-system-specific process-tree commands. |

The [Milestone 0 review](docs/MILESTONE_0.md) records architecture, authentication, budget and matching decisions.

## Milestone 1

| Decision | Rationale and consequence |
|---|---|
| Use owner-scoped D1 records with validated JSON and atomic revision checks | The same implementation handles local and private hosted records. A stale browser must refresh before saving. A dedicated row per opportunity preserves the source and review together. |
| Parse text PDFs in the browser and confirm individual CV excerpts | Original files stay on the device. AI extraction is an explicit action that sends supplied text to the provider. Scans require pasted text. |
| Keep career facts, interpretations and hypotheses distinct | Users confirm facts. Every selling point cites evidence. Uncertain career directions and unverified listings cannot establish eligibility. |
| Derive the manual review from quoted lines and explicit user decisions | A bilingual phrase match suggests candidate evidence. Only a reviewed link to a confirmed fact supports a positive requirement decision. Profile edits invalidate previous reviews. |
| Introduce one read-only Arbeitnow adapter in M1 | The owner requested live German-market leads in this slice. One bounded attributed feed page supports local filtering. The application stores user-supplied snapshots privately and leaves shared redistribution for a licensing review. |
| Gate every paid call through a single D1 ledger | Model availability, operator-verified rates, atomic reservations and conservative treatment of uncertain outcomes bound spend. No default live model or paid task is enabled. |
| Use an explicit loopback development mode | The owner can exercise the entire journal before provisioning Access. The built artifact uses production authentication. |

## Milestone 2A

| Decision | Rationale and consequence |
|---|---|
| Paginate Arbeitnow with at most 3 sequential requests built locally as `?page=N` | The documented contract is `?page=` with `links.next` and `meta.current_page`. The free API asks users not to abuse it. We never fetch a provider-supplied URL. `links.next` only signals continuation and must be the same HTTPS host, path and exactly page N+1. Anything else stops the search with an explicit reason. Commercial use needs the provider's agreement, which the owner has not sought. |
| Cap deadline, bytes and records | 25 s overall (10 s per request), 4 MB per response, 8 MB total, 300 records. Later-page failures keep earlier results and are labelled partial. A first-page failure stays a source error. |
| Rank deterministically; keep AND filtering | Every query word must appear (substring) in title, company or description, in umlaut-expanded or folded spelling. Order: most query words in the title, then weighted score (title whole word 30, title substring 15, company 8/4, description 3/1, phrase bonus), then newer `created_at`, then provider order. Ranking never widens the match set. Limitation: `C#`, `C++` and `.NET` lose punctuation, and there is no synonym or stemming support. |
| Deduplicate by slug or canonical URL, never by title | Listings are not merged unless they share a provider ID or a canonicalized URL. Nothing is stored; results stay in the browser response. |

## Milestone 2B

| Decision | Rationale and consequence |
|---|---|
| Add Adzuna Germany as an optional, separately selected provider | Sources checked 2026-12-07: developer.adzuna.com/overview, /docs/search, /docs/terms_of_service and the public OpenAPI file behind /activedocs. Country `de` is listed. The documented endpoint is `https://api.adzuna.com/v1/api/jobs/de/search/1` with `app_id`, `app_key`, `what_and` (all words), `where`, `results_per_page`, `sort_by`. Responses contain snippets only. Permitted uses: personal job search, publishing Adzuna listings, personal or academic research. Any other use needs written agreement. Commercial organizations get a 14-day trial, then a licence. The free tier is for evaluation and no fixed quota is published, so none is assumed. |
| Keep it disabled without both server credentials | No request is made when unconfigured. The UI shows Adzuna as unavailable. Credentials are format-checked and used only in the Worker. |
| Treat the credential-bearing URL as secret | Adzuna requires query-string authentication. Errors are mapped to fixed codes and never carry the URL or cause. The adapter uses `redirect: error`, a 10 s deadline, a 1 MB body cap and at most 50 rows. |
| Show the required attribution and provenance | Each Adzuna result carries a linked "Adzuna" label (at least 116×23 px) to adzuna.de. The UI says results are snippets, links go through Adzuna, and listing presence does not prove an active vacancy. Result links must be HTTPS on adzuna.de or adzuna.com. Others are dropped and counted. Nothing from Adzuna is stored except what the owner chooses to save as a private job snapshot. Terms require removing acquired data on termination. |
| No cross-provider ranking or merging yet | Adzuna sorts by relevance on its side. Arbeitnow keeps the local ranking. A unified ranker is a later task. |
| Raise the Arbeitnow per-page schema limit to 1000 rows | A real first page has returned 300 rows, which the previous 200-row limit rejected as a source error. The total scan stays capped at 300 records. A larger page is truncated and marked partial, and pages above 1000 rows are still rejected. |

## Milestone 2C

| Decision | Rationale and consequence |
|---|---|
| Add an explicit "all enabled sources" search that shows provider groups, not one merged ranking | Terms checked 2026-12-07. Adzuna (developer.adzuna.com/docs/terms_of_service) permits personal job search and publishing Adzuna listings with a linked "Adzuna" label on each advert, requires removing acquired data on termination, and says other uses need written agreement. It does not mention combining with other sources. Arbeitnow (arbeitnow.com/terms and the API response `meta.terms`) provides the API as is, asks for a link back, may revoke access, and grants viewing for personal, non-commercial use. It does not mention combining either. Neither text clearly permits interleaving or re-ranking, and credentials are not permission. The search therefore shows separately labelled groups in each provider's own order. Arbeitnow keeps its existing local query rubric. Adzuna keeps Adzuna's order. A combined ranking needs the owner's written confirmation from both providers or a decision to accept the risk. |
| Run each eligible provider once, in parallel, and never call a disabled one | Arbeitnow stays within 3 pages and 300 scanned records, Adzuna within 1 page. There are no retries, background calls or storage. A hard overall deadline (Arbeitnow's 25 s plus 2 s) stops a stuck provider. The page disables the search button while a request is pending and ignores responses after any input change. |
| Report per-source outcome: ok, partial, empty, failed or disabled | One failure never removes another source's results. Failures carry only a fixed code. Counts stay distinct: returned by sources, merged duplicates and displayed. |
| Merge duplicates only on identical verified identifiers or an exact safe URL | Within a provider: the same source ID or the same safe URL. Across providers: the same safe URL only, and every other attribution stays in `alsoAt`. The URL key lowercases the host (done by URL parsing), drops the default port, fragment and known tracking parameters (utm_*, fbclid, gclid) and sorts parameters. It keeps path and query case, www, trailing slash, ports and every other parameter (including `ref`). The earlier Arbeitnow key lowercased everything and stripped www, so it was tightened. Titles, companies and locations are never compared. Adzuna redirect URLs are never dereferenced or treated as employer URLs. |

## Milestone 2D

| Decision | Rationale and consequence |
|---|---|
| Add a pure, versioned assessment (`assessment-v1`) for owner-recorded snapshots | It reads only the owner's explicit review decisions, current confirmed facts and must-have conditions, never vacancy text. Statuses: stale, not_reviewed, blocked, needs_check, worth_reviewing. Counts keep mandatory and preferred requirements, gaps and unknowns apart. No percentage or probability is produced. |
| Missing, stale, unsupported or unreviewed evidence is never positive | A met or partial mark counts only if at least one linked fact still exists with mode fact. Otherwise it is reported as unknown and counted as unsupported. A changed profile makes the whole review stale. Must-have conditions never decided stay unknown. Unclassified lines block "worth reviewing". |
| A mandatory gap or condition conflict is a blocker, preferred gaps are not | Blocked jobs never enter the shortlist. Preferred gaps lower the order but do not reject. Unknown stays distinct from gap. |
| Wording is "worth reviewing after source verification" | Manual snapshots have an unverified source, so nothing is called ready or eligible. |
| The shortlist uses owner-recorded, reviewed jobs only and holds at most five | Search results are neither copied nor analysed. Dismissed jobs are excluded. The list is not padded. Order: preferred met, preferred gaps or partials, distinct evidence facts, saved before open, newer snapshot, then ID. Nothing is persisted, so no migration was needed. |
| Evaluation is a synthetic offline harness plus a private owner protocol | 14 synthetic non-personal cases check the rules. Real-owner evaluation needs permission and stays under ignored `private/`. It is not run, and it is only a preliminary baseline before the 30–50 listing golden set. |

## Milestone 2E

| Decision | Rationale and consequence |
|---|---|
| Store applications in their own table with real columns | Migration 0004 adds `applications` with a server-generated ID, non-null owner, `UNIQUE(user_id,job_id)`, a composite foreign key to `opportunities(user_id,id)`, CHECK constraints on status, date format and field length, and owner indexes. No existing table or row changes. A cross-owner reference fails in the database as well as in the Worker. |
| Reuse the journal revision and atomic batch | Create, update and remove are commands in the existing envelope. The Worker resolves the owner and job from owner-scoped state. A stale client gets `STALE_REVISION`, and a second create for the same job gets `DUPLICATE_APPLICATION`. |
| Status is owner-reported and separate from the job disposition | The six statuses are what the owner says, not an employer confirmation. Disposition (open, saved, dismissed) is unchanged by tracker edits and the reverse. No history is written, and no status or date is inferred. |
| Forward moves are free, other moves need an explicit correction | Allowed without a flag: preparing to applied or withdrawn, applied to interview, offer, rejected or withdrawn, interview to offer, rejected or withdrawn, offer to rejected or withdrawn, and staying put. Anything else needs `correction: true`, which the UI asks the owner to confirm. The application date must be a real calendar date, not after today in Europe/Berlin, and not set while preparing. The due date is optional, never inferred from the job text, and may be in the past. |
| Removal needs `confirm: true` and deletes only the tracker row | The job snapshot, review and career facts stay. The record can be created again afterwards. |
| Incomplete, stale or unverified reviews warn but do not block | The owner may have applied for real. The card shows the unverified vacancy, stale review and missing evidence warnings. The app sends nothing to employers or anyone else. |

## Milestone 2F

| Decision | Rationale |
|---|---|
| Produce deterministic scaffolds from selected confirmed evidence | The evidence map reads saved requirement decisions and current facts, including reviewed responsibilities. Partial matches provide possible transferable examples. Missing or unsupported links remain unknown. Scaffolds include only selected fact text and recorded role and company fields, with localized rewrite and verification placeholders. Job descriptions, feed snippets and requirement quotes stay in the workspace for reference. |
| Use one private draft per application, language and document type | Four available slots cover the two document types and the two languages. Each slot is editable in place. The owner can save a draft with no evidence, or attach up to six current links. Deleting the application cascades to its draft slots. |
| Record a profile edit revision and job review revision | Profile edits and re-reviews invalidate earlier local approval while preserving text. Monotonic revisions prevent a reverted edit from reactivating a review. All writes still share the optimistic journal revision and atomic D1 batch. |
| Keep owner review and plaintext export local | The checklist records the owner's review of their own text. The browser copies or downloads that text directly. No model or delivery integration is needed. |

## Milestone 3A

| Decision | Rationale |
|---|---|
| Use explicitly selected job reviews and one representative per safe canonical link | Prefer the latest review revision, then the latest snapshot and stable ID. A title never acts as identity. Linkless records remain individual examples, and excluded, unreviewed and stale records stay visible in the selected-sample audit. All coverage is based on private manual snapshots. |
| Keep skill mapping small and editable | Recognize five explicit bilingual skill labels. Compound phrases require owner confirmation. Pay, work conditions, authorization and credentials are verification topics. Distinct job counts can overlap across status or requirement-kind columns when a job has multiple relevant quotes. |
| Rank offline practice with documented tie-breaking | From five counted vacancies onward, compare distinct supporting vacancies first. Then apply the session's explicit interest, mandatory before preferred, known gap before partial, shorter estimated time and stable skill key. Below five, use individual examples and skip the frequency term. |
| Scope persistence to job selections, labels and task records | Task references are checked against the selected current review in the journal transaction. Preserve task content after reviews or profile evidence change. The existing profile form handles any later confirmation of a fact. |

## Milestone 3B.1

| Decision | Rationale |
|---|---|
| Use D1 as the authority for leases and checkpoints | A unique active index controls concurrency, and every stage commit checks the lease token, previous stage and pinned journal revision. Finalization and archive creation commit together. Retrying after a crash or a lost response reuses the saved run. |
| Keep the local Cloudflare Workflow opt-in | Wrangler 4.171.0 with the Vite integration ran the isolated binding locally. The Workflow receives IDs and invokes the tested D1 runner. Its binding and entrypoint stay separate from the default build. |
| Archive summaries and owned references | A briefing needs counts, status and due dates plus links to original records. Minimal summaries can be retained when later changes make the archive stale. Deleting a briefing purges its checkpoints and keeps the retry key. |
| Pin the Berlin calendar day and defer scheduling | The manual run compares owner-recorded due dates against the day at start. The next milestone uses an opt-in Berlin date key and DST-aware due logic, with provider permissions and live acceptance checked separately. |

## Milestone 3B.2

| Decision | Rationale |
|---|---|
| Key scheduled attempts by owner and Berlin day | The optional scheduled day distinguishes the entry point without recreating the existing run tables. Both entry points keep the owner-wide active lease. Deleting the archive preserves the day key. |
| Resolve wall time to the first eligible instant | Spring gaps advance to the first valid minute. Repeated autumn times use their first occurrence. The dispatcher checks the current day only and retires an expired previous-day attempt. |
| Fence schedule edits with the existing journal revision | Edits and opt-out invalidate unfinished work pinned to earlier settings. The owner can still read previously completed archives. |
| Keep scheduled provider integration offline | The reviewed documents describe specific API uses and conditions. Scheduled polling and persistence still need applicable provider approval and owner authorization. The local path records separate gate states with no live requests. |

## Milestone 4A

| Decision | Rationale |
|---|---|
| Daily landing reads existing state only | The first screen must stay truthful. It reuses the journal and the existing briefing read and adds no endpoint, schema or provider call. Starting a run stays on the briefing page. |
| Keep a single stylesheet with CSS variables | Smaller change than a new CSS architecture, matches the spec tokens and keeps behavior untouched. System fonts avoid remote requests and unlicensed font files. |
| Add one navigation click to two older journeys | The default page moved from the profile to the Daily landing. The tests still assert the same behavior. |

## Milestone 4B

| Decision | Rationale |
|---|---|
| Measure contrast from the rendered page | Token tables miss states such as hover. The audit reads computed colours and fails on the old stylesheet, so it catches a regression and not only the values chosen. |
| Keep screenshot capture opt-in and ignored | Images of any workspace can reveal records. They live in `private/`, come only from a fresh synthetic database and are not committed. CI does not run the capture. |
| Reuse the synthetic rule cases and add only label arithmetic | `tests/eval/synthetic-cases.ts` already checks the assessment rules. The new module only turns owner labels into counts with denominators, so there is no second matching implementation. |
| Treat missing labels as missing | Zero or correct defaults would flatter small samples. Each metric reports its denominator and an unlabelled count; a zero denominator prints as unmeasurable. |
| The evaluation command reads only `private/` and never echoes values | Label files can contain private judgements. Invalid input is reported by field path and code only. |

## Milestone 5A.1

| Decision | Rationale |
|---|---|
| Strip string-length keywords and the UUID pattern from the wire schema | Support in strict mode is not confirmed; a rejected request would leave a held reservation. Zod still enforces every limit locally after the answer. |
| Pin `service_tier: default` and hold on any other reported tier | The reservation assumes standard pricing. A different tier makes the real cost unknown, so the reservation stays held instead of recording a guessed amount. |
| Hold on cache writes and on malformed or null usage | Their pricing or size is not established. Fail closed is the existing rule. |
| Refuse an input that does not fit `contextTokens` before reserving | UTF-8 bytes are an upper bound on tokens. Otherwise a request the provider will reject holds a reservation forever. |
| Allow a `contextTokens` smaller than the real window and cap it at 272000 | A smaller value only lowers reservations and is safe because oversized requests are refused. The pricing page lists long-context rates above 272000, which a flat rate would under-reserve. |
| Reject placeholder policy values by pattern | A copied sample must never enable a call. The documented sample is also expired and all zeros. |
| Add prompt and schema to the cache key and bump the prompt version | Changing either must never reuse an old answer. |
| Hold-forever reservations stay, with a documented manual settlement | Releasing automatically would assume billing accuracy. The cost is operational and is stated, not hidden. |
| Keep one concrete live plan, not a live test | Live calls need a separate written owner approval. This milestone made none. |

## Milestone 5B.1

| Decision | Rationale |
|---|---|
| Keep the spend ledger, revision sequence and identity row on reset | Deleting rows that enforce caps would let a delete-and-retry cycle erase uncertain usage. Only personal content and cached model output are removed. The ledger holds no CV or job text. |
| Block reset while a briefing is queued or running, and re-check inside every statement | An active run fences the owner's data. A run that starts between check and batch makes the whole reset a no-op instead of a partial deletion. |
| Require a typed phrase, the current revision, same-origin JSON | Deletion is irreversible. The phrase is deliberate friction and the revision refuses a stale tab. |
| Export raw table contents, decoded, without `user_id` and `cache_key` | It lets the owner see exactly what is stored. A test ties the table list to the schema so a new private table cannot be forgotten. |
| Fence the AI cache write to the journal revision | A provider answer can arrive after a reset or edit. Without the fence a late write would restore personal content or an answer for an old profile. |
| Backup is a local-file command with new-name-only targets under `private/` | It cannot reach a remote database, cannot overwrite, and cannot be pointed at live state, so a typo cannot damage real data. Restore produces a verification copy. |
| Add an optional `smoke` limit instead of only documenting the ceiling | The existing caps are $1, $2 and $30, so a procedure alone cannot keep a first live check at two calls and USD 0.50. The guard is lifetime and database-wide on purpose and is documented as smoke-only. It does not replace the provider's own limit. |
| No change to authentication code | The audit found no defect. Tests lock the current behavior; hosted Access stays unverified until an owner-approved staging exists. |

## Milestone 6A — product realignment

| Decision | Rationale |
|---|---|
| Keep F01–F15 and add F16–F26; add capability IDs C1–C8 | Stable IDs for tests and issues; nothing existing is renumbered. Capabilities group features by the promise they deliver. |
| Say outright that infrastructure completeness is not user value, and audit against the vision | Test counts hid that the interview is fixed, skill detection is keyword-based and the CV is a scaffold. The audit states status per capability with code references. |
| Four-way evidence status (observed, interpretation, aspiration, unknown) | The owner needs to see what is their word and what is a guess; aspiration must never count as evidence of ability, and unknown must produce a question, not a claim. |
| Hybrid connection method: rules baseline, model proposals, reference validator, owner confirmation | Rules alone (nine word groups) cannot find cross-domain links; a model alone is unverifiable prose. Validating by reference (facts, quotes, dates) keeps the model out of the truth path and keeps a free baseline. |
| Typed relational rows, no graph database or vector store | The chain is a small owner-scoped relation like `learning_tasks`. D1 with composite foreign keys already gives ownership and stale handling. |
| Qualitative strength words, no match percentages | A percentage invites false precision; the existing assessment never produced one. |
| Master career record before any finished CV | Titles, employers and dates cannot be correct if they only live in free-text facts. A CV validator needs a structured source. |
| CV and letter first among application materials; the rest as separate small issues | They are the artifacts the owner takes outside the app; the rest reuse the same citation and placeholder rules. |
| Export through browser print and a print stylesheet, to be confirmed in S5 | Keeps document text on the device and gives selectable text without a server renderer. Not yet tested; S5 acceptance includes extraction checks. |
| Separate deterministic contract tests from human and live semantic evaluation | A schema-valid or mocked pass cannot show insight or CV quality. Fictional generic cases only; real data stays private. |
| Slice order S1 to S9 with S5-lite allowed first | S1 is the largest gap and feeds the rest; the owner may need a usable application sooner and the inputs for it already exist. Acceptance and safety are never waived. |
| Documentation only in this issue | No migration, live call or code, as the issue requires; every slice that needs one asks for approval. |

## Milestone 6B — Deep Identity Intelligence (offline)

| Decision | Rationale |
|---|---|
| No migration: derive coverage from stored turns and recompute proposals from current state | The issue forbids a migration without separate approval. A turn answering the question this planner would ask for a fact and dimension counts as covered, so an answer or a skip is never asked twice. The cost is disclosed: nothing about status or rejection is persisted. |
| Confirmation is a new command that re-validates and then writes the existing `fact` | The client can never submit a trusted fact. The server checks the profile pin, quote, ownership and confirmation, and stores only the owner's text and the source quote. |
| Aspiration is stored as mode `explore` with interest-type kinds; unknown is never confirmable | Keeps a wish out of every factual draft and match, and keeps a gap a question, not a claim. |
| Interpretation needs the owner to write their own sentence | Copying rule or model prose into a fact would launder a guess into evidence. |
| Heuristic filters are labelled as limits and tested as limits | Number, title, credential and sensitive-term checks are word lists. A pass is not truth. Passing fixtures that a human must reject are kept as tests so the limit stays visible. |
| Instruction-like source text is rejected and excluded from model input | Cited text is the owner's, but pasted text can carry instructions. Rejecting it narrows the injection surface; it is a heuristic, not a guarantee. |
| Live path is a constant, not a configuration | There is no environment variable to flip by mistake. Enabling it later is a code change with its own review and the existing budget guard. |
| Rule candidates are the visible fallback | Free, offline, honest. Every one is labelled a keyword rule and the owner may reject it. |
| `wireSchema` exported from `ai.ts` for reuse | The identity schema must pass the same strict-subset conversion as the four existing tasks without copying it. |

## Milestone 6C — Market Intelligence (offline)

| Decision | Rationale |
|---|---|
| Compute everything in the browser from saved jobs; no route, no table | The issue forbids a migration without approval. The inputs already exist and the functions are pure, so they can later move behind a stored model without change. |
| Reuse Growth's inclusion rules (export `vacancyKey` and `latestFirst`) | One definition of "a distinct reliable vacancy" keeps Growth and Market counts consistent and avoids a second dedupe policy. |
| Counts need five distinct identifiable jobs; below that, examples only | A frequency from one to four listings looks like a market fact and is not. The existing Growth threshold applies. |
| Rule output is a proposal; a separate "owner confirmed" count | A word match is not a requirement. Showing both numbers lets the owner see how much rests on their own review. |
| A multi-skill or negated line is never counted until the owner decides | Splitting "SQL or Python" or counting "no SQL required" would manufacture demand. |
| Credentials and work conditions are separate categories | A degree or a hybrid-work line is not a skill; mixing them inflates skill counts and invites wrong advice. |
| Prefix matching with a catalog the owner can extend by custom labels | Transparent, bilingual and auditable. The known cost (compound tails, other senses of a word) is documented and tested rather than hidden. |
| Search plan includes only owner-confirmed terms and blocks private text | Query text leaves the device when the owner searches by hand. Sentences from the owner's facts, contact data and sensitive words must not. |
| Adjacent roles are exploratory and come from confirmed facts only | A keyword hit is a hint. It must not read as ability or as a vacancy match. |
| Market panel is a collapsed section on the Growth page | Keeps the existing Growth view and its tests intact (a page-wide checkbox locator collided with an always-open list) and adds no navigation. |
| Semantic path is a constant-disabled adapter with strict validators | Same pattern as S1: prepare and test the contract offline, enable only after an owner-approved smoke. |
| No change to identity confirmation | The fence check found no demonstrated defect; five regression tests document the existing guarantees. |

## Milestone 6C persistence (issue #34)

| Decision | Rationale |
|---|---|
| Owner approval (issue #34, AskUserQuestion answer "로컬·테스트 범위만 승인"): one scoped migration, `0009_intelligence_memory.sql`, for exactly five private tables (`identity_reviews`, `market_role_families`, `market_terms`, `market_observations`, `market_sample_jobs`), applied to **local and test databases only**. It does NOT authorize a remote or production migration, deployment, live or paid model/provider calls, real owner data, or any other schema change. | Scope recorded exactly as approved. |
| Persist decisions and owner corrections only; never the computed summary | A stored count can drift from its jobs; recomputing keeps one source of truth. |
| Family IDs are server UUIDs shown as `f-<uuid>`; catalog slugs are not stored | Prevents collisions between custom names and market-v1 slugs; explicit adapters keep the preview unchanged. |
| Review key is (status, source, slot, quote); evidence hash stored at decision time | A rejection hides only the identical proposal on unchanged evidence; changed evidence is distinguishable and reconsideration is explicit. |
| Confirmation review has a cascading FK to its fact; a trigger removes reviews that cite a removed fact | SQLite composite SET NULL would null the owner column. Cascade plus trigger keeps privacy: no deleted personal text survives. |
| Confirm, review and revision bump in one D1 batch | No fact without its review and no review without its fact. |
| Staleness computed at read time (hash / job review revision) | Nothing is rewritten silently; the owner revalidates explicitly. |
| Restore compares only relationship keys present in the manifest | Older backups remain restorable; new backups carry the new checks. |
| Observations are server-validated against the stored job quote | A client cannot persist an invented requirement or a foreign job. |

## Milestone 6C persistence — PM review follow-up (issue #34)

| Decision | Rationale |
|---|---|
| Evidence chain lives in `content` JSON, set key in `slot`; no new table or column | Stays inside the approved five tables. |
| New migration 0010 (trigger only) instead of editing 0009 | 0009 is already on main; a forward migration is testable from a populated 0009 database. |
| `current` needs all cited facts unchanged, confirmed, the same rule version, and a recorded chain | A secondary fact changing must not leave a stale interpretation looking valid (S3 trusts this). |
| Different evidence set = different proposal | An old rejection must not suppress an interpretation built on other evidence. |
| Created fact survives deletion of a cited fact | It is the owner's own wording; only the owner removes it. The review (derived data) is removed. |
| No retroactive evidence for old reviews | Provenance is never fabricated. |
| Per-observation review pin checked on the server; unchanged stale labels preserved | Prevents silent promotion and silent deletion of labels. |
| Choosing another family detaches from the saved one | Prevents overwriting a saved family by accident. |

## Milestone 6C integrity (issue #36)

| Decision | Rationale |
|---|---|
| Migration approval record (issue #36): migration 0010 (trigger replacement only; no new table or column) had been merged in PR #37 before this issue asked for separate approval. The owner was asked and **retroactively approved 0010 for local/test databases only** ("0010을 로컬·테스트 범위로 소급 승인"). Remote or production application remains unapproved. **This issue adds no migration.** | Recorded exactly as answered. |
| `trust` field and `trustedReviews()` gate | Legacy rows stay readable but cannot feed S3 until restated. |
| Revalidation of identity chain takes owner-chosen fact IDs | Provenance is never reconstructed or guessed. |
| Re-pinning the same stale market label is only possible through `market_revalidate` with exact quotes | A save cannot silently promote a label; an edited label is a deliberate correction. |

## Milestone 6D — Connecting the Dots (issue #39)

| Decision | Rationale |
|---|---|
| No migration; connections, forward/backward views are computed on every visit and owner review is session-only and labelled | The issue forbids a new migration without separate approval; computing keeps staleness automatic and avoids a second source of truth. |
| Direct relation only for a named tool or language, and on a mandatory line only after the owner's own "met" | Shared words about activities (training, operations) prove similarity, not capability; the rule baseline must not promote an unknown mandatory item. |
| Adjacent is always weak and carries no selling point; transferable is at most moderate; direct strong needs two facts and owner "met" | Strength is capped by what is mechanically supportable. |
| `gap` only from the owner's own "gap" review; no evidence is `unknown` | Absence of a record is not a contradiction. |
| Evidence provenance is derived from the owner's records (`verified`/`unverified`/`none`), never accepted from a proposal | Ordinary confirmed facts stay eligible with their real source; nothing is invented. |
| Model path prepared, constant-disabled, answers are proposals validated by the same `checkConnection` | Same pattern as market-ai; mechanical consistency is proven, semantic truth is not. |
| Owner state in the backward view comes only from the owner's job reviews; the rule hypothesis is shown beside it | A hypothesis must not raise a met/partial state. |
| Connections section sits on the 성장 탐색 page, not a new nav entry | Keeps existing navigation tests and layout stable. |

## Durable Connection Memory — migration 0011 approval (issue #41)

The owner explicitly approved migration 0011 (`connection_reviews`, `connection_facts`, plus a target table) for **local and test databases only**. Remote or production application remains unapproved. Only the owner's decision (confirm / correct / reject) is stored; proposals are recomputed and a stored decision is trusted only while it validates against current records. Prior migrations 0009/0010 are unchanged. Rationale: S4 growth planning must consume only owner-reviewed connections, not rule/model hypotheses.

## S4 Growth Intelligence (issue #43)

- **Computed preview, no migration.** No durable plan, history or resource table is proposed or written; edits and the accepted plan are session-only and labelled so. Rationale: the issue grants no migration approval, and the plan can be recomputed from stored S1–S3 data on every visit.
- **Owner review is the only source of requirement state.** Connections, rule hypotheses and completed tasks never raise it; owner-confirmed, still-valid connections are shown as hypotheses.
- **Unknown means verify first.** An unknown requirement gets a verification item; credentials and conditions are verification items, never training; language is its own kind.
- **Documented sort, no scores.** Tier (mandatory gap, mandatory unknown, mandatory partial, other), then sample frequency only at five or more distinct vacancies, then label. Effort numbers are labelled estimates with an owner override; no completion date is produced.
- **No resource creation.** Only owner-typed https links, labelled owner-provided or owner-verified.
- **Handoff audit fix.** Family-target validation now requires every cited job to be a counted, deduplicated member of the saved sample.

## S5 CV Studio (issue #45)

- **Migration 0012 approved for local and test databases only** (owner answer "0012 로컬·테스트 한정 승인"). Four owner-scoped tables with composite FKs; 0009 to 0011 and `application_drafts` unchanged. Remote or production application remains unapproved.
- **Structured fields are never edited inside a document.** Titles, employers, institutions, periods, language levels and headings must equal the master record; the owner changes the master record, and a version made from the old values turns stale. Rationale: the issue forbids invented dates, titles or employers, and a document that can drift from its source cannot be validated.
- **Bullets are confirmed facts verbatim, or the owner's own edit.** An owner edit starts unverified, and "reviewed" is refused while one is unverified or adds a number, title word or credential that no cited source contains. Fixed template wording (headings, greetings, placeholders) is recomputed by the validator.
- **No translation, no fluent generation.** The baseline never rewrites text; German or English documents built from facts written in another language are flagged for the owner. Rationale: a rule-based translator would raise or lower scope silently.
- **Append-only versions.** A database trigger aborts updates; a new review or edit is a new version. A version is `stale` when a record it was made from changed (text kept) and `invalid` only when nothing explains a mismatch. Deleting a cited fact deletes the versions that quoted it (privacy over history), the entry itself stays.
- **Clean output is the browser's print function.** No external PDF service; print CSS gives one column of selectable text and the clean view carries no provenance. Placeholders or Korean text left in a reviewed version need an explicit acknowledgement before printing.
- **S4 stays session-only.** Persistence of the growth plan is not a dependency of the CV and is a separately approved follow-up.

## S6.1 Application materials (issue #47)

- **Migration 0013 approved for local and test databases only** (owner answer "0013 로컬·테스트 한정 승인"). Two additive owner-scoped tables, `material_versions` and `material_version_facts`. 0012's `document_versions.document_type` CHECK only allows `cv` and `letter`, and the issue forbids changing a merged migration or coercing kinds, so the new kinds live in their own tables. `application_drafts` and `document_versions` are unchanged. Remote or production application remains unapproved.
- **Motivation letter is not the cover letter and is never generated by default.** It has its own contract and a UI label "선택 자료". The owner's reasons are a visible placeholder unless the owner writes them; a confirmed `transition` fact may be quoted verbatim, but interest, objective, industry and nationality facts are never used to make a motivation. Rationale: the issue forbids inferring motivation from nationality or aspirations.
- **Contact name and recipient e-mail are owner input only.** The builder never fills them. An address must look like one; a missing one stays a placeholder in the copy and is listed in the readiness panel.
- **Attachments are a checklist, not a claim.** The email text carries only a placeholder sentence about attachments. A checklist entry points to an existing version of this application (or the generic CV) or names a file the owner will attach by hand. Its status (ready, draft, stale, missing, owner file) is computed on read. A save with a missing existing attachment is refused. No file is read, uploaded or sent.
- **Reuse over reimplementation.** The `line` primitive, template recomputation, fact-verbatim rule, claim check (`unsupportedClaims`), readiness semantics, stale-with-reason versions and the append-only plus cascade-on-fact-delete design are the same as S5; only the document shapes differ.
- **Semantic drafting stays disabled.** The proposal contract and validator exist and are tested, but there is no route or key. A proposal can only become an unverified owner edit and may not contain contact data, instruction-like text, sensitive attributes, an attachment or sending claim, or an unsupported number, title or credential.
- **Print and copy.** Plain text copy and `.txt` download come from reviewed, current versions only, with no provenance and no attachment list. A print target flag makes only the chosen document print.

## S6.2 Professional profile and portfolio (issue #49)

- **Migration 0014 approved for local and test databases only** (owner answer "0014 로컬·테스트 한정 승인"). Two additive owner-scoped tables, `profile_versions` and `profile_version_facts`. A profile is not tied to a vacancy, so it has no application key; scope is `general`, a saved family id, or a case subject. 0012, 0013 and existing tables are unchanged. Remote application remains unapproved.
- **Aspirations are never experience.** Interest, objective, transition and industry facts live in their own list under a fixed "not experience yet" heading; the validator rejects such a fact in an experience line and a non-aspiration in the list. Rationale: the issue requires aspirations clearly separate from established experience.
- **Hypotheses, not claims.** A connection appears only if the owner reviewed it, it is still current for the chosen family, and every cited fact is part of it; it is shown with its evidence, labelled a hypothesis, and left out of copy, download and print.
- **Headline and about are the owner's words.** A title is never inferred; the template is a placeholder. Case study narrative fields and the link are the owner's; a link must be https without credentials and is never fetched.
- **Private evidence versus clean export.** A case keeps its verbatim evidence facts for the owner; the clean text excludes them, provenance and hypotheses. Personal identifiers in owner-written lines are flagged; confidentiality of employer information is a standing warning because no rule can detect it.
- **Reuse.** The CV section validator checks profile sections (exact titles, employers, periods, fact lines); the line, template recomputation, claim check, stale-with-reason and append-only plus cascade design are shared with S5 and S6.1. The disabled proposal contract shares its mechanical rejections with application materials.
- **No platform assertions.** Output labels are generic (Headline, About, Experience); platform character limits are not claimed or checked.

## S6.3 Interview intelligence (issue #51)

- **Migration 0015 approved for local and test databases only** (owner answer "0015 로컬·테스트 한정 승인"). Two additive owner-scoped tables, `interview_versions` (composite FK to `applications`) and `interview_version_facts`. 0012 to 0014 and existing tables are unchanged. Remote application remains unapproved.
- **The question set is computed, not stored.** It derives from the requirement review, confirmed facts and reviewed connections, so it cannot go stale or invent employer facts. Only the owner's answer is stored. Question ids hash the requirement kind and quote and not the category, so an answer keeps its identity when the owner's assessment changes; the validator then flags a changed category as `REQUIREMENT_CHANGED`.
- **Feedback is a checklist, not a score.** No number, probability, readiness or language grade is produced, because a deterministic surface check cannot support one. Practice never changes a fact, an assessment or a tracker status.
- **An outcome is reported, a hypothesis or absent**, chosen by the owner; clean notes label a hypothesis. Gap questions ask for what the owner does not know and how they would learn or verify it, instead of a result.
- **Semantic drafting stays a hard-disabled contract** reusing the shared mechanical rejections; no new gateway path.

- **S6.3 evidence-integrity fix (PM review of PR #52).** Personal number, title and credential claims in a STAR answer are checked only against the evidence the owner selected for that answer. The vacancy's requirement wording, job title and company are employer context and never a personal source; facts cited elsewhere do not count. Only a motivation answer may name the target company and role (as the target). Goals, interests, transitions and industries (aspiration kinds) are refused as achievement evidence (`EVIDENCE_INVALID`) and are not pre-filled. Clean notes label an unstated result "not stated" and a hypothesis result as an assumption.

## S6.4 Application communication (issue #53)

- **Migration 0016 approved for local and test databases only** (owner answer "0016 로컬·테스트 한정 승인"). Two additive owner-scoped tables, `communication_versions` (composite FK to `applications`, kinds `application_follow_up`, `interview_thank_you`, `status_inquiry`) and `communication_version_facts`. `material_versions` keeps its two kinds and 0012 to 0015 are unchanged: widening the 0013 CHECK would have rewritten an existing table, and these drafts have different events and review rules.
- **Events are explicit.** The tracker only knows the application date and a status. The interview date, attendance and a received reply are stored in the owner's draft as owner input. "interview" status means planned or running, never attended; the application date is copied from the tracker only when the status is not "preparing", otherwise it is the owner's entry or unknown.
- **Employer context versus personal claims.** What the owner reports about the conversation is context and is checked for invented promises, decisions, deadlines, pressure and attachment claims. Personal number, title and credential claims rest only on the evidence the owner selected, as fixed in the S6.3 review.
- **Suggested follow-up date is computed, not stored.** Known date plus an owner interval of 3 to 60 days; no schedule, reminder or send.
- **Semantic drafting stays a hard-disabled contract**; no new gateway path.

## S7 Career Atlas (issue #55)

- **A computed view, not a graph store.** No migration or graph database: the Atlas is derived on read from facts, saved jobs and reviews, family samples, stored connection reviews and applications, so it cannot disagree with them and nothing needs backup or reset handling.
- **Edge status carries the trust.** Only owner-reviewed links and structural relations are walked by default. Undecided rule proposals are `hypothesis`, hidden until the owner asks. Stale, invalid and rejected links go to a history list and are never re-offered. Gap and unknown relations are not links.
- **Unknown is not a gap, and potential is not readiness.** They are separate node kinds with different wording. A family with fewer than five distinct eligible vacancies shows examples only, with no percentage or ranking.
- **Text first.** The lists and detail panel are the complete interface. The SVG path map is a prototype shown only with an explicit synthetic flag; real-data visuals stay disabled until the owner approves the screenshots.
- **Navigation only.** Atlas buttons open existing sections and write nothing; the growth plan appears only as the existing computed preview.


## D1.2 Visual identity v2: lavender-indigo (issue #59, PR #58)
- **Decision.** The journal aesthetic (beige, forest green, serif, sharp corners) is retired for the prototype direction. New system: cool canvas #F7F8FC, primary indigo, soft lavender surfaces, semantic state colours defined independently of the brand colour, system fonts, 200ms motion with reduced-motion support. Rationale: the owner asked for a premium, soft, interactive workspace and rejected the journal look; the dot-to-path motif keeps the product idea (real connections) without ornament.
- **Scope.** Design lab only (`docs/design-lab/v2`). Production components, routes, data, migrations and security behaviour are untouched; D2 rollout needs owner signoff of the visuals first.
- **Brand colour is not a status colour.** Hypothesis violet is a darker, dashed/half-filled variant so it is not confused with the primary action colour.
- **Brand starting colours adjusted for accessibility.** #6D5EF5 with white text is 4.6:1 (marginal), so the filled controls use #5B4AE6 (5.89:1); #8EA3FF is decoration only.
- **No new dependencies.** Plain JS/CSS, system fonts, no animation library, no remote asset.
- **Honesty rules carried over.** Counts are derived from records, never scores; hypotheses need an explicit confirmation; documents never claim C1 when only B2 is recorded.

## D2.0 Phase A — Quiet Intelligence (issue #60, 2026-12-10)
- **Decision.** Replace the saturated lavender-indigo hero and wash with a cool neutral canvas, solid mist hero with dark text and a single dusty indigo accent (#635C9E). Lab only; no production change.
- **Rationale.** Owner liked the fluid structure but not strong lavender. Hypothesis moved to slate blue so the status colour stays distinct from the brand accent.
- **Gate.** Phase B (production tokens and shell) needs explicit owner approval of the revised screenshots.

## D2.0 Phase B — token-level production foundation (issue #60, 2026-12-10)
- **Decision.** Transfer Quiet Intelligence by changing semantic tokens and a few shell/Today rules, aliasing legacy names, rather than rewriting components.
- **Rationale.** Keeps all routes, behaviour and print output intact and the change reviewable; page-level redesign stays in later D2 slices.

## D2.1 — Explore as panes, not routes (issue #61, 2026-12-10)
- **Decision.** Keep one page (`공고 연구`) and switch panes with CSS and local state instead of adding routes or hash history. The add form, search results and selected job live in one component so unsaved text and server-revision fences are untouched.
- **Rationale.** No new API, route or persistence; existing tests and the five-destination shell stay valid. The cost is that the back button leaves the page rather than the pane.

## D2.2 — Studios stay mounted; the preview reuses the print renderer (issue #62, 2026-12-10)
- **Decision.** Switch studios by hiding, not unmounting, and render the A4 preview with the same `CleanDoc` as the print area under a different class inside `.no-print`.
- **Rationale.** Hidden panes keep unsaved input without new persistence; one renderer prevents a preview that differs from the exported document, and the separate class keeps the `.print-doc` print path and its tests untouched.
