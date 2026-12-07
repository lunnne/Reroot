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
