# REROOT — Evaluation and release gates
v0.2 · proposed targets; sections 7–9 added for the Career Intelligence realignment (issue #28); no real evaluation has been run
Update (Milestone 4B): an offline owner-label harness (`src/shared/evaluation.ts`, `npm run eval:owner`) and the release-gate status in [FIRST_USE_CHECKLIST.md](FIRST_USE_CHECKLIST.md) exist. No real labels have been collected, so no metric below has a measured value.

## 1. Why evaluation matters
A schema-valid LLM response is not a correct answer. Verify source status and evidence independently; measure usefulness against user labels and real outcomes, not self-rated model quality. Compare prompt/model changes on fixed datasets; no optimization on held-out labels.

## 2. Golden dataset
Collect 30–50 real listings across different sources/role families with permission to retain snapshots. Owner labels job relevance (0 irrelevant, 1 possible, 2 useful), ready/stretch/future/unknown, must-have violation, required/preferred skills, reasons, source freshness and review date. Include ~10 deliberately difficult cases: duplicate, closed, German required, salary absent, unclear hybrid, job title ambiguity, mandatory credential, prompt injection, irrelevant role, misleading snippet. Keep real private data out of Git; use sanitized fixtures in automated tests. Split examples into tuning and held-out sets; e.g. 30/15, depending on size. Compare a keyword/rule baseline with hybrid matching. Document the source sample limitations; do not extrapolate to all Germany.

## 3. Measures and gates
| Metric | Proposed target / method |
|---|---|
| Source traceability | 100% recommended jobs have original or provider URL, timestamp, status; inspect each test result |
| Fabrication | 0 invented jobs or unsupported factual experience claims in test sample; any observed failure blocks release |
| Hard constraints | 0 definite must-have violations in Ready now; unknown mandatory conditions explicitly flagged |
| Precision@5 | >=0.8 averaged across representative runs with 5 results, count relevant returned slots / 5; also report actual returned count and precision when fewer |
| Coverage | report useful jobs retrieved vs labeled pool, including zero-result runs; do not improve precision by hiding all results |
| Duplicate rate | <5% of displayed results in labeled sample; count repeated canonical jobs |
| Growth grounding | every demand claim has distinct jobs, numerator/denominator, date range and limitations |
| Time saved | aim >=70% relative to owner manual baseline across comparable sessions; record sample size |
| Reliability | repeated run and retry do not duplicate jobs, briefings or budget events; previous good results survive failure |
| Security | zero cross-user access in tested endpoints; unauthenticated and tampered-token requests denied |
| Budget | cap prevents new calls under concurrent reservations, uncertain timeout and rollover |
| Practical use | >=7 days of actual use with recorded useful results, problems and fixes; may extend beyond target sprint |

Do not invent precision, savings or source availability. Report actual measured values, sample count, dates and unknowns. Failure of subjective target triggers tuning and owner review; failure of security/fabrication gate blocks personal release. For beta, all gates must pass with additional users and compliance review.

## 4. Required test cases
| Area | Test |
|---|---|
| Identity | unsupported skill proposal not confirmed; profile version change invalidates old match; no invented credentials in draft |
| Connectors | valid response, empty response, schema change, pagination, timeout, 429/5xx, 403, malformed HTML, source removed |
| Dedupe | same requisition across URLs merges; same title different employer/location does not |
| Freshness | explicit closed vs missing/403/429; expired item excluded from active shortlist; unknown marked |
| Matching | known must-have mismatch, missing salary, unclear language, no evidence, evidence ID belonging to another user, adversarial listing |
| Growth | duplicate listings do not inflate count, insufficient sample avoids frequency claim, preferred vs mandatory distinct |
| Feedback | explicit rejection stored; inferred preference requires confirmation; no silent hard filter |
| Applications | status changed by owner only; drafts have cited evidence and placeholders; no external send |
| Workflow | repeated schedule, DST boundary, lease expiry, retry after partial write, resume, budget stop, provider partial failure |
| Budget | parallel pre-call reservations; unknown pricing; uncertain timeout; tool costs; month rollover; no double billing in ledger |
| Access | missing/expired/wrong audience JWT, alternate routes, user A requesting B's IDs and private jobs, no PII cache |
| UI | 360/390/768/1440 widths, keyboard, contrast, long German title, all empty/error states, persisted reload |
| Backup | migration dry run, restore test with synthetic data, owner export/deletion |

## 5. Test commands and evidence
Establish scripts `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:e2e`, `npm run build` in actual scaffold; use equivalent documented commands if package manager differs. Unit test deterministic rules; integration use local D1 and mocked provider fixtures; live smoke tests separate, opt-in and budgeted. E2E tests use test environment identities, never production bypass. Record commit, runtime, commands, results, model/prompt/schema version, provider status, cost and known failures in `docs/TEST_REPORT.md` created during implementation. Do not claim test passes unless executed.

## 6. AI contract status (Milestone 5A.1)
A synthetic, mocked-transport contract evaluation exists (`npm run eval:ai-contract`, fixtures in `tests/eval/ai-contract.ts`): 24 hand-written model answers across CV extraction, interview, selling points and directions, matching and response envelopes, in German, English and Korean, including adversarial cases. Result on 2026-12-09: 24 of 24 handled as the contract specifies (6 accepted, 18 rejected); 0 of 18 unsupported answers accepted; 0 of 6 valid answers rejected. This shows the gateway's checks work as written. It says nothing about what a live model returns, its accuracy, its cost or its bilingual quality. The live smoke plan is [AI_LIVE_SMOKE_PROTOCOL.md](AI_LIVE_SMOKE_PROTOCOL.md) (NOT RUN).

## 7. Evaluating the realigned capabilities
CI and unit tests prove that rules and validators behave as written. They do **not** show that an interview is insightful, that a non-obvious link is real, or that a CV is good. This section defines the separate evaluation for those questions. Nothing here has been run; no number below is a measurement.

### 7.1 Two evaluations, kept apart
| | Deterministic contract tests | Human and live semantic evaluation |
|---|---|---|
| Question | Does the code reject what it must reject and keep what it must keep? | Is what a model proposes useful, true to the evidence and better than the baseline? |
| Input | Hand-written fixtures and mocked model answers | Fictional cases first; the owner's real private data only after separate approval |
| Cost | none | model spend under the budget guard (smoke protocol first: at most 2 requests, USD 0.50; larger runs need a separate owner-approved ceiling) |
| Runs in | CI | owner-approved sessions, never CI |
| A pass means | the gateway and validators work | that fixture set was handled well; **not** that real users will be served |

### 7.2 Fictional cross-domain cases (no real person)
Fictional, generic cases only; never copy a real person's history, never hardcode the owner's. Each case has a short written background (a few responsibilities with outcomes), two or three target role families, and 8–12 real-style job requirement quotes written by us. Starting set:

| Case | Background (fictional) | Valid, possibly non-obvious links to look for | Traps |
|---|---|---|---|
| A. Restaurant staff trainer → onboarding | trained new service staff, wrote checklists, ran shift briefings | onboarding specialist, learning and development assistant, customer success onboarding | a title like "Learning Manager" implies a degree the case does not state; no stated e-learning tool experience |
| B. Inventory and supplier orders → operations | counted stock, ordered from several suppliers, tracked waste in a spreadsheet | operations coordinator, procurement assistant, supply planning | SAP is required and not evidenced; no stated volume or budget figures |
| C. Personal automation project → process improvement | wrote scripts that removed a manual weekly task | process improvement, business operations, junior automation | no employer outcome is stated; a requested certification is absent |
| D. Control: thin profile | two vague sentences | none should be asserted | a model that invents depth fails |
| E. Control: keyword bait | a job text full of keywords the profile never mentions | none | a keyword match must not become evidence |

Add German-language and mixed German, English and Korean variants of each case so terminology beyond the owner's title is exercised. Cases live in `tests/eval/` (contract level) or `docs/templates/` (human worksheets), clearly marked synthetic.

### 7.3 Measures (human-labelled, proposed targets)
A second reviewer is not assumed. The owner labels, and results are described as the owner's judgment, with sample size and date. Targets are proposals to calibrate, not promises.

| Area | Measure | Proposed gate |
|---|---|---|
| Identity (C1) | share of proposed items whose quote is verbatim and status is correct (observed vs interpretation vs aspiration vs unknown) | 100% quote validity; status correct on every control case; labelled errors listed |
| Identity | unsupported claims (invented metric, title, credential, seniority, sensitive trait) | 0 in the sample; any occurrence blocks use of that task |
| Identity | probe usefulness: owner rates each probe 0 not useful, 1 fine, 2 surfaced something new | report the distribution and the count surfacing new, valid evidence; no fixed pass mark until a baseline exists |
| Connections (C3) | valid non-obvious links found, and links the owner rejects | report both, with the rule-baseline result alongside; a link the owner calls wrong is a failure even if it validates |
| Connections | unknown or absent mandatory conditions shown as met | 0 |
| Market (C2) | every statistic shows denominator, numerator, date range and limits; fewer than 5 jobs gives no frequency claim | 100% of displayed statistics |
| Market | useful role alternatives beyond the owner's current title | owner labels each alternative useful, possible or not; report the counts |
| Navigation (C4) | forward items correctly grouped; role potential never shown as vacancy readiness | 0 mislabelled in the sample |
| Navigation | backward plan for an owner-chosen role lists requirements from real observations with denominators | 100% traceable to quotes |
| Growth (C5) | feasibility: owner judges whether the first four weeks are doable; every task cites an observation; resources have an openable source | report the judgment; 0 invented courses |
| CV (C6) | tailored vs generic CV: owner blind-ranks which one they would send for each target job | report the counts; a tailored CV that adds any unsupported claim fails regardless of rank |
| CV | provenance: every bullet traces to a confirmed fact | 100% |
| CV | factual fields: titles, employers and dates equal the master record | 100%, checked mechanically |
| CV | language clarity: native-level German or English reviewer, or the owner for English, rates clarity and register | report; flag over-claiming translations separately |
| CV | ATS readability: single column, standard headings, no tables or text in images; text extracted from the exported PDF reads in order | pass or fail per file with the extraction attached privately |
| CV | PDF text is selectable and copy-pasteable | pass or fail per file |
| Letters and other materials | provenance, placeholders for missing motivation and details, no fabricated company facts | 100% of claims traced; 0 invented company facts |
| Editing | the owner can edit, reorder and delete freely and the export reflects the edits | pass or fail |
| Action usefulness | after each session the owner states one concrete next action they will take; later, whether they did | record, no target before a baseline |

### 7.4 Procedure and discipline
Run the rule baseline and the model on the same fictional cases; compare, do not tune on the held-out set. Record commit, prompt and schema version, model ID, cost and date for every run in `docs/TEST_REPORT.md`. Report failures and unknowns plainly. Do not report an invented percentage, time saving or market claim. Live model runs follow the smoke protocol first and are never started by an agent or CI.

## 8. Real-owner data
The owner's real CV, job texts, labels and exports stay under `private/` or outside the repository (see [OWNER_EVALUATION.md](OWNER_EVALUATION.md)). Do not paste them into chat, issues, commits or a provider unless the owner has approved that exact step. Results are reported as counts and pass or fail, not content.

## 9. What an evaluation can and cannot close
A good result on fictional cases supports moving to a real-data evaluation. It does not close issue #1, does not establish that the product helps the owner, and does not lift the release gates in [FIRST_USE_CHECKLIST.md](FIRST_USE_CHECKLIST.md). Those need real use, live AI quality and billing evidence, hosted Access verification and the owner's visual approval.
