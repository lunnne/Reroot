# Project progress

## Milestone 0 — local foundation

The React workspace, Worker API, Access JWT verification and D1 membership migration are implemented. Windows verification covers the Worker build, strict types, lint, local migration, eight JWT tests and seven built-preview tests. See [the test report](docs/TEST_REPORT.md) for run details and [the roadmap](docs/ROADMAP.md) for exit criteria.

The repository includes a Linux environment setup script and a common verification command for Desktop, Cloud and GitHub Actions. Remote CI and a clean Codex Cloud run still require a connected private repository.

Next milestone: persist user-confirmed evidence and private manual job snapshots, then save an evidence-linked match and verify it after reload.
