# REROOT — Evaluation and release gates
v0.1 · proposed targets; no tests executed yet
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
