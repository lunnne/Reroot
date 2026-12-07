# Project progress

## Milestone 0 — local foundation

The React workspace, Worker API, Access JWT verification and D1 membership migration are implemented. Windows verification covers the Worker build, strict types, lint, local migration, eight JWT tests and seven built-preview tests. See [the test report](docs/TEST_REPORT.md) for run details and [the roadmap](docs/ROADMAP.md) for exit criteria.

The private GitHub repository now hosts the milestone baseline. Desktop, Cloud and GitHub Actions use `npm run verify`. The first Ubuntu runner exposed a missing type-output directory on clean checkouts. The typecheck command now creates that directory. Consult [Verify runs](https://github.com/lunnne/Reroot/actions/workflows/ci.yml) for the result on each commit. A Codex Cloud task run is still pending.

Next milestone: persist user-confirmed evidence and private manual job snapshots, then save an evidence-linked match and verify it after reload.
