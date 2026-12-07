# Milestone 1 — Identity intelligence and first job matching

**Status: PARTIAL.** The local journal and evidence-review workflow are implemented. The free Arbeitnow feed was verified live. The integrated acceptance test that saves a review against two lines from a current real listing still needs an authorized run. Live AI recommendation quality and production access require separate evaluation.

## What works locally

1. Open the loopback journal, add a career objective or experience, and select its category and strength. Edit or remove records in the profile.
2. Read a text PDF, TXT or pasted CV. Select an excerpt or explicitly request optional AI classification. Review and confirm before adding it. The original file stays in the browser.
3. Answer or skip an interview question. The next local question uses the profile and past turns. Saved answers can become confirmed evidence.
4. Inspect the sources and limitations behind a selling point. Career directions are preliminary. Local bilingual search terms are available for recognized role families. Open-ended goals need human or model interpretation.
5. Search one recent Arbeitnow page by German or English terms and location. Follow the attributed link and transfer its title, company and source to a private entry. Paste source text you may retain.
6. Review source lines, correct their classification, compare mandatory working conditions and link confirmed evidence. Unsupported qualifications start as unknown. Save the review, record feedback, save or dismiss the opportunity and reopen it. Each reviewed line has a next action. Changes to the profile flag old decisions for review.

## Provider and AI decisions

The public job-board endpoint responded with HTTP 200 and a JSON page containing 300 records during inspection. The opt-in connector smoke test subsequently passed. This revealed a live response larger than the original 250-record schema limit. The adapter now accepts up to 1,000 records within a 4 MB response limit and displays up to 25 filtered leads. A listing is a lead with a source and collection time. Employer-confirmed vacancy status, complete German market coverage and permission for a shared commercial archive remain unverified. [Arbeitnow API](https://www.arbeitnow.com/blog/job-board-api) · [Arbeitnow terms](https://www.arbeitnow.com/terms)

The Responses adapter accepts four explicit tasks with prompt version `identity-v1`. Zod and server-side checks validate exact CV quotes, requirement coverage and referenced IDs. A dedicated provider project and operator-verified model/rate policy are required. No model was selected for production. The ledger records tokens, including cached input, and reconciled estimates in integer micro-USD. It holds uncertain charges, caps each call at $1, daily owner usage at $2, and all owners in one ledger at $30 per UTC month. The $20 target is visible in the journal. **Paid testing cost: $0.** [Configuration](README.md#optional-ai-configuration)

## Verification

| Area | Result |
|---|---|
| Strict types, lint and offline unit/integration suite | PASS. 20 tests passed. Two opt-in live tests are skipped by the default command. Includes mocked Responses reconciliation, uncertain usage, tenant boundaries and revision conflicts. |
| Built Worker and local journal | The production smoke suite passed seven browser checks. A separate local run passed two journal journeys covering PDF confirmation, saving, reloading and dismissing. The consolidated run is recorded in the test report. |
| Free job source | PASS for live feed discovery. PARTIAL for source-to-review acceptance. The follow-up network request for the integrated test was declined. |
| Hosted identity, live AI and model quality | NOT VERIFIED. No public deployment, real applicant records or paid model calls were used. |

[Test commands and results](docs/TEST_REPORT.md) · [Implementation decisions](DECISIONS.md) · [Current data model](docs/DATA_SCHEMA.md)

## File map

| Area | Changed files |
|---|---|
| Runtime and dependencies | `.dev.vars.example`, `package.json`, `package-lock.json`, `vite.config.ts` |
| Database | `migrations/0002_journal.sql`, `migrations/0003_cached_usage.sql` |
| Contracts and analysis | `src/shared/journal.ts`, `src/shared/analysis.ts` |
| Worker | `src/worker/index.ts`, `journal.ts`, `arbeitnow.ts`, `ai.ts` in the same directory |
| Interface | `src/web/main.tsx`, `Profile.tsx`, `Jobs.tsx`, `client.ts`, `cv-file.ts`, `styles.css` in the same directory |
| Verification | `playwright.journal.config.ts`, `tests/journal-preview.ts`, `tests/journey/{journal,cv}.spec.ts`, `tests/unit/{history,journal,live-feed}.test.ts`, `tests/e2e/foundation.spec.ts` |
| Documentation | README, PROGRESS, DECISIONS, this report and the architecture, data schema, roadmap and test documents under docs |

## Remaining risks and next task

The manual requirement extractor is line-based. Mixed prose, non-requirement text or ambiguous wording need review. The free connector reads one page and cannot confirm freshness at the employer. Scanned PDFs require pasted text. Local journal reads currently return the owner's full snapshot, which will need pagination before larger workloads. Model schema validation cannot establish semantic truth. Budget enforcement assumes verified prices and one paid ledger per project.

**Next milestone gate**: review a small set of real German and English jobs against owner-confirmed evidence. Record false positives, missed transferable skills, mandatory constraints and unknowns before enabling a paid model or expanding provider coverage.
