# Implementation gap audit against the Career Intelligence vision
Date: 2026-12-09 · Commit baseline: main `963673e` · Method: reading the code and docs, no execution beyond what earlier milestones recorded. Source: issue #28, [PRODUCT_SPEC.md](PRODUCT_SPEC.md) v0.2.

## How to read this
Status words, strictest first:
- **Verified offline** — implemented and covered by deterministic tests in this repository (CI), with synthetic data only.
- **Partial** — a real but narrower piece exists; the gap is stated.
- **Missing** — nothing implements it.
- **Live-owner unverified** — applies to everything: no real owner data, live model call or hosted environment has been used. A mocked-transport contract test is **not** evidence of live behavior or quality.

Infrastructure completeness (private workspace, owner scoping, budget guard, backup, export, scheduling shell, tracker, revision and stale handling, accessibility and contrast checks) is high. **User-value completeness** for the vision is low: the pieces that discover hidden value, understand the market, connect the two and produce a finished application are mostly scaffolds, keyword rules or absent. Test counts (318 unit tests, 13 + 7 browser tests) measure the first, not the second.

## Summary table
| Cap. | Status | One line |
|---|---|---|
| C1 Deep Identity Intelligence | Partial (offline slice delivered) | Adaptive probe planner, four-way proposal contract, mechanical validators and an owner confirm, correct and reject path exist offline (Milestone 6B); status and rejections are not persisted, the AI path is disabled and live semantic quality is unmeasured. |
| C2 Market Intelligence | Partial (offline slice delivered) | Role families, bilingual normalization baseline, distinct-job sample counts with a five-job threshold and a bounded search-plan preview exist in a session-local view (Milestone 6C); nothing persists, no live semantic extraction, no provider data is stored in bulk. |
| C3 Connecting the Dots | Partial | Owner-linked requirement→evidence reviews and keyword suggestions exist; no typed evidence→skill→requirement→role→selling-point chain |
| C4 Bidirectional Navigation | Partial / Missing | Forward-style shortlist of owner-recorded jobs exists; backward (target role → requirements → gaps → plan) is missing |
| C5 Growth Intelligence | Partial | Evidence-backed gap counts over an owner-selected sample and manual learning tasks exist; no roadmap, prioritization, resources or demonstration model |
| C6 Application Studio | Partial (scaffold) | Tracker and bracketed draft scaffolds exist; no finished CV, cover letter, master record, versions, PDF export or other materials |
| C7 Career Atlas | Missing | Text lists only; a design spec exists |
| C8 Ongoing Career Agent | Partial | Manual briefing and a local-simulated schedule exist; production scheduler and live discovery are inactive by design; feedback is a note |

## C1 Deep Identity Intelligence — Partial

**Update, Milestone 6B (offline):** an adaptive probe planner, the four-way `IdentityProposal` contract, mechanical validators and an owner confirm, correct and reject path now exist with tests. Still open: persistence of status and rejections (needs an approved migration), a live model path (hard-disabled), and any measured semantic quality.
**Implemented and verified offline:** typed facts (17 kinds; modes fact, mandatory, preferred, explore) with provenance `manual | cv | interview` (`src/shared/journal.ts`); confirmation before anything is a fact; local text and PDF extraction before ingestion (`src/web/cv-file.ts`); an AI CV-classification task that must return verbatim quotes and no contact details (`src/worker/ai.ts`, mocked transport only); an AI interview task that returns one follow-up; skipped and answered turns persist and are not repeated; stale handling when facts change.
**Gaps:**
- The default interview is a **fixed list** of Korean questions (`nextQuestion` in `src/shared/analysis.ts`): one per employment, project or achievement fact ("what problem did you solve and what result"), then four generic prompts. It does not look for a missing situation, action, outcome or constraint, and is not adaptive. The AI interview task is the only adaptive path and has never run live.
- **Implicit skill discovery is keyword-level.** `suggestedEvidence` matches nine literal concept groups (coordination, customer, analysis, design, leadership, communication, project, German, English) in Korean, German and English. The strengths and directions view uses substring matching on four hard-coded role families (customer support, project coordination, data analysis, graphic design) and "skill" links are substring matches of a skill fact in a project fact. Cross-domain strengths such as a restaurant trainer's onboarding ability are not found by rules. The AI `insights` task could propose them but is mocked-contract tested only.
- No **observed fact / plausible interpretation / aspiration / unknown** distinction. Mode and kind approximate it (`explore` is closest to aspiration); an interpretation has no stored status and "unknown" is not a state of a profile item.
- Sensitive traits are excluded only by prompt wording and a contact-detail regex. There is no validator that rejects a proposal mentioning a protected attribute.
- No metric, seniority or credential validator beyond "quote must be verbatim" for CV proposals.
**Live-owner unverified:** model quality of every AI task; the owner's real interview experience.

## C2 Market Intelligence — Partial (thin)
**Implemented and verified offline:** manual pasted job text split into exact-quote requirement lines with kind (mandatory, preferred, responsibility, unclear) by German, English and Korean section headings and cue words (`extractLines`); collection date, source URL, content fingerprint and per-owner dedupe; Arbeitnow discovery (up to 3 pages, 300 records, exact-URL dedupe, relevance order) and optional Adzuna (25 snippets, attribution) with per-provider status and coverage; every snapshot labelled unverified; provider terms documented; scheduled discovery blocked.
**Gaps:**
- **Literal heuristics, not semantic extraction.** Kind detection depends on headings and phrases; a requirement written as prose or in another idiom becomes `unclear`. A line over 2000 characters or more than 120 lines drops the whole extraction.
- **No role-family, role normalization or skill normalization.** Growth uses a closed vocabulary of five skills (German, English, SQL, Python, Excel) matched by regular expressions; everything else is `unmapped`. There is no mapping the owner can correct beyond a label per quote.
- **Manually reviewed job samples are not market intelligence.** The only aggregation is the owner-selected, reviewed sample in Growth. It does show a distinct-job denominator and per-skill counts, but only for those five skills, and it is not tied to a role family.
- **No bilingual or adjacent-role search plan.** `SearchPlan` in AGENT_SPEC section 2 is unimplemented. Scheduled terms are up to four owner-typed strings and the live path is disabled. Nothing proposes German or English synonyms or neighbouring roles.
- No statistics by role family, no sample-coverage report across families, no date-range statements outside Growth.
**Live-owner unverified:** real German listings through the owner's evidence; Adzuna live; retention permissions for any bulk use.

## C3 Connecting the Dots — Partial
**Implemented and verified offline:** the owner-reviewed link requirement quote → confirmed evidence IDs with met, partial, gap, unknown (`review` command); evidence IDs validated against the owner's own confirmed facts; deterministic `assessment-v1` (bands: stale, not reviewed, blocked, needs check, worth reviewing) that never turns an unknown mandatory item into met and never produces a percentage; stale reviews flagged on profile change; AI `match` task whose output must contain exact quotes, valid evidence IDs and may not turn absence into a gap (mocked contract tests: 24 of 24 handled as specified, which says nothing about a live model).
**Gaps:**
- No **typed chain** evidence → transferable skill → requirement → role → selling point. A strengths entry links facts and a free-text skill string; a review links a quote to facts; nothing joins them or stores the role and the selling point.
- No stored rationale, strength, limitation, contradiction or next verification per connection.
- Non-obvious roles are not explored; the four phrase-matched role families are the only direction logic, and rules label directions `future` or `stretch` (`ready` can only come from the unverified AI task).
**Live-owner unverified:** semantic quality of any proposed connection.

## C4 Bidirectional Navigation — Partial / Missing
**Implemented and verified offline:** forward-style "내 후보 목록": up to five owner-recorded, reviewed jobs whose mandatory requirements and must-have conditions all have confirmed evidence, listed with quotes, linked evidence, source link and next action, and separately jobs with known gaps or unknowns (`src/shared/assessment.ts`, `Shortlist.tsx`). Daily landing page summarizing real records.
**Gaps:**
- **Forward** starts from saved vacancies, not from role families. There is no step from evidence to plausible role families to listings, no "role potential" separate from vacancy readiness, and no stretch-or-verify grouping beyond assessment status.
- **Backward is missing.** There is no way to choose a target role and see its requirements, the confirmed gaps and a plan. Growth begins from the owner-selected vacancies, not from a target role.
- The two directions are not available together.
**Live-owner unverified:** whether the shortlist helps real decisions ([OWNER_EVALUATION.md](OWNER_EVALUATION.md) NOT RUN).

## C5 Growth Intelligence — Partial
**Implemented and verified offline:** owner-selected sample of reviewed jobs; owner labels for each requirement quote from a fixed vocabulary; per-skill counts with denominators (distinct jobs), mandatory and preferred split and stale flags; learning tasks (server ID, one exact requirement quote, one of five skills, editable title, purpose, minutes, deliverable, completion note, accepted, rejected or completed); completion does not add evidence (the profile form is the only route).
**Gaps:**
- Tasks are created **one at a time** from a requirement; there is no roadmap, no weekly plan, no ordering rule (the priority formula in AGENT_SPEC section 5 is documented and not implemented), no effort or feasibility model, no apply-while-learning list.
- No resources, courses or certifications, and no practice, project or portfolio evidence model; no distinction between knowledge and demonstrated capability beyond the rule that completion is not evidence.
- Vocabulary limited to five skills; plans cannot cover other competencies.
- Not driven by a target role (see C4).
**Live-owner unverified:** whether the tasks are useful or feasible.

## C6 Application Studio A–Z — Partial (scaffold)
**Implemented and verified offline:** application tracker (status, dates, next action, notes, owner-only changes); drafts per owner, application, document type (cv or letter) and language (de or en): editable text up to 16,000 characters, up to six evidence IDs from current positive reviews, review status, stale detection and original text kept, copy and text download.
**The existing "CV" and "letter" are scaffolds, not finished documents.** `draftScaffold` (`src/shared/preparation.ts`) emits bracketed instructions ("[Check the evidence and rewrite in English]") around the owner's raw confirmed-fact text. A "CV" draft is just those blocks plus a warning line; a "letter" adds a subject line, salutation placeholder, motivation placeholder and closing placeholder. It rewrites nothing, translates nothing, and has no sections, summary, experience, dates, titles, skills, education or languages.
**Missing:**
- **Master career record.** Facts are free text with a kind; there are no structured role, employer, start and end date, education, language-level or certification entries, so a CV cannot state "factual job titles and employment dates" except by copying whatever the owner typed into a fact.
- Full structured CV; full cover letter; motivation letter; application email; LinkedIn or Xing text; portfolio guidance; interview questions and STAR preparation; follow-up and thank-you drafts.
- Evidence selection and relevance ordering beyond "the owner picks up to six".
- A live preview, a why-this-fits explanation per phrase or section, and provenance kept apart from a clean export.
- **Per-application versioning:** one draft per owner, application, type and language is overwritten on save; there is no version history.
- **Print or PDF export.** PDF is imported (text extraction) but never produced; there is no print stylesheet, ATS check or text-selectability test.
**Live-owner unverified:** everything about real use.

## C7 Career Atlas — Missing
No Atlas exists. `DESIGN_SPEC.md` describes it and gates it on search quality. Nothing to verify.

## C8 Ongoing Career Agent — Partial
**Implemented and verified offline:** manual briefing runs with pinned inputs, checkpoints, archive and idempotency; a Berlin-local schedule row and simulated runs (local dispatch only), one scheduled run per Berlin day, permission-blocked discovery states; Workflow-shaped resume and lease fencing; budget reservation across all AI calls; owner export, reset and offline backup.
**Gaps:** the production scheduler is inactive by design and discovery inside it is permission-gated; feedback is a disposition plus the latest note per job, with **no proposal flow** for preference changes (F08's "repeated dislikes suggest a preference change" is not implemented); learning completion and application outcomes do not feed back into profile or plan proposals.

## Cross-cutting
| Area | Status |
|---|---|
| Owner scope, Worker-side authentication, same-origin, cross-owner tests | Verified offline (5B.1) |
| Hosted Access, private staging | Not tested; no resources exist |
| Budget guard, strict-schema gateway, offline contract evaluation | Verified offline with mocked transport |
| Live model access, quality, billing, retention, EU processing | Live-owner unverified; smoke protocol NOT RUN |
| Real-owner evaluation, 7-day use | NOT RUN |
| Owner visual approval | NOT DONE |

## Consequence for planning
The highest-value gaps are, in order: C1 semantics (nothing downstream is better than the evidence it consumes), the C6 finished CV and letter (the only output the owner takes outside the app), C2 and C3 (the market and the link between it and the person), then C4 backward navigation and C5 roadmap. The plan in [ROADMAP.md](ROADMAP.md) Part II sequences these into independently testable slices.

**Update, issue #34 (persistence):** C1 and C2 decisions now persist locally: stored identity reviews (confirm, correct, reject, reconsider, evidence-change detection) and stored role families, terms, samples and owner corrections with freshness and revalidation. Semantic quality is still unmeasured and the real-owner gates (deleted legacy issue #1) remain required. Remote application of migration 0009 is not done and needs owner approval.

**Update, issue #36:** C1 and C2 memory now carries multi-evidence provenance with trust states, explicit revalidation for legacy identity reviews and for exact stale market quotes, and per-label freshness. Semantic quality remains unmeasured; the real-owner gates (deleted legacy issue #1) remain. 0010 is approved for local/test only; nothing is applied remotely.

## Update — Milestone 6D (issue #39)

**C3 Connecting the Dots — Partial (offline typed chain delivered).** `connection-v1` joins evidence → skill → exact job line (or trusted observations) → role → selling point with rationale, limitation, contradiction and next check, validated against current records, with a free rule baseline and a disabled, mocked model path. **Still missing:** durable connection reviews (no migration approved; proposal in PROGRESS.md), live semantic quality, owner evaluation.
**C4 Bidirectional Navigation — Partial (computed, side by side).** Forward (experience → role families → saved vacancies in assessment bands) and backward (selected saved family → requirement states with denominators) both exist and are usable together. **Update (issues #41, #43):** durable owner decisions exist for local/test databases (migration 0011) and apply-while-learning is now part of the S4 computed plan. **Still missing:** remote application of 0011 (not approved), durable S4 plan, real-owner usefulness check.

**S4 Growth plan — Partial (computed preview, session-only edits).** Priority tiers (mandatory gap, mandatory unknown, mandatory partial, other), verification-first for unknown, separate credential, condition and language items, bounded weekly allocation with owner-editable estimates, owner-provided resources only, stale detection against an accepted snapshot. **Limits:** no durable plan or history, effort values are rule estimates, templates are generic exercises, no live or web resource lookup, semantic quality unmeasured.

**S5 CV and cover letter — Partial (rule-based, persisted for local/test).** Delivered (issue #45): structured master record, generic and tailored CVs, cover letter, why panel, mandatory-unknown list, editable lines with explicit owner verification, append-only versions with computed staleness, clean single-column print output verified through a Chromium-generated PDF (selectable text, reading order, one column, no provenance). **Still missing:** fluent translation or polishing (disclosed, not attempted), a semantic generation path, real-owner usefulness check, remote application of 0012 (not approved), S6 artifacts.

## Update — Milestone 6G (issue #47)

S6 application artifacts: motivation letter and application email are **Implemented offline** (deterministic, owner-reviewed, append-only, 0013 local/test approval only). Not implemented: semantic drafting (disabled contract only), interview preparation, any send or attachment path. The S5 positive connection-ranking case is now tested. Real-owner and live gates remain open.

## Update — Milestone 6H (issue #49)

Professional profile drafts (LinkedIn, Xing) and portfolio case studies are **Implemented offline** (deterministic, owner-reviewed, append-only, 0014 local/test approval only). Not implemented: semantic drafting (disabled contract), any platform integration or publication, interview preparation. The S6.1 inspection found no demonstrated regression. Real-owner and live gates remain open.

## Update — Milestone 6I (issue #51)

Interview question planning and STAR practice are **Implemented offline** (deterministic, owner-written, append-only, 0015 local/test approval only). Not implemented: semantic drafting (disabled contract), audio or recording, a language-ability or readiness assessment, follow-up and thank-you email (S6.4). No profile-version deletion or ownership regression was found in S6.2. Real-owner and live gates remain open.

## Update — Milestone 6J (issue #53)

Follow-up, thank-you and status-inquiry drafts are **Implemented offline** (deterministic, owner-reviewed, append-only, 0016 local/test approval only). Not implemented: semantic drafting (disabled contract), sending, scheduling, calendar or notification. The S6.3 PM review defect (claims borrowing vacancy wording) was fixed and CI-verified before merge. Real-owner and live gates remain open.

## Update — Milestone 6K (issue #55)

The Career Atlas is **Implemented offline** as a computed read-only view (no migration). Text exploration, filters, history and sample limits are tested. The visual path map is a **synthetic prototype only**; real-data visuals are disabled pending owner screenshot approval. Not implemented: whole-graph layout, any write from the Atlas, live or semantic analysis. Known limitation: `forwardView` in `connections.ts` lists duplicate vacancies per family (the Atlas uses `sampleEntries`). Real-owner and live gates remain open.
