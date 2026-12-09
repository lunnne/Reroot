# First-use checklist and release gates

Status date: 2026-12-09, Milestone 5B.1. Values: **PASS** (observed in this repository's tests or by inspection), **FAIL**, **NOT TESTED**. Nothing here marks issue #1 complete. No gate below was exercised against a hosted environment, a paid model or a live provider.

## A. Before the first real record (owner actions)
- [ ] `git status` clean and `private/` ignored (`git check-ignore private/x` prints a rule).
- [ ] `npm run db:migrate:local` applied; server started with `npm run dev:journal` on a trusted machine only.
- [ ] You decided where private labels live (`private/evaluation/`) and will not paste real text into chat, issues or commits.
- [ ] You made a backup before any migration of real data: stop the server, then `npm run db:backup -- backup --db <state file> --name <new-name>` ([BACKUP_RESTORE.md](BACKUP_RESTORE.md)).
- [ ] You downloaded an export from "내 데이터" and stored it privately before using reset.

## B. Release gates
| Gate | Status | Evidence or what is missing |
|---|---|---|
| Local owner-scoped access | PASS (local only) | Owner IDs come from the server identity; unit and journey tests cover cross-owner reads and writes with synthetic users. |
| Production authentication (Cloudflare Access) | NOT TESTED (Worker side PASS offline) | The Worker rejects missing, expired, tampered, wrong-issuer, wrong-audience and unregistered identities, fails closed without configuration and limits the dev identity to loopback (`tests/unit/access-routes.test.ts`). No Access application, hostname, issuer or audience exists; anonymous and alternate-route denial on a hosted URL is unverified. See [PRIVATE_STAGING_CHECKLIST.md](PRIVATE_STAGING_CHECKLIST.md). |
| Hosted staging and separate resources | NOT TESTED | No staging or production D1 database, hostname or secret exists. |
| Cost guard | PASS (unit tests, mocked transport) | Reservation, held uncertain requests, tier and cache-write holds, null or malformed usage, over-limit reservation, oversized input, expired and placeholder policy, and overrun stop are unit tested with a stubbed provider (Milestone 5A.1). NOT TESTED with a real model, real pricing or a billing dashboard. |
| AI request contract | PASS (offline) | Strict-schema conformity, refusal and incomplete handling and semantic output checks are tested against documented rules ([AI_READINESS.md](AI_READINESS.md)). Parts of the vendor guide were read as a summary; re-read before the first live call. |
| Paid AI quality and billing | NOT TESTED | No key was configured and no live request was made. The smoke plan is [AI_LIVE_SMOKE_PROTOCOL.md](AI_LIVE_SMOKE_PROTOCOL.md) (NOT RUN). Retention and EU processing for the project are not verified. |
| Provider permissions | PARTIAL | README records that the free Arbeitnow endpoint was exercised separately; this milestone did not repeat it. The API asks clients not to abuse it and requests attribution. Adzuna is NOT VERIFIED live and needs a licence for commercial use. Scheduled discovery stays blocked because permission and retention are unresolved. |
| Source status | PASS (by design) | Every snapshot is labelled unverified; the assessment never reports a posting as open. |
| Scheduled operation | NOT TESTED | Local simulation only. No production cron or Workflow was configured. |
| Backup and restore | PASS (local, synthetic) / NOT TESTED hosted | `npm run db:backup` backs up and restores a local D1 file with verified counts, relationships, migrations and ledger, refuses overwrites and remote targets, and a failed migration was recovered in a test ([BACKUP_RESTORE.md](BACKUP_RESTORE.md)). Hosted D1 restore and Time Travel were not run. |
| Export and deletion | PASS (offline) / NOT RUN on real data | Owner-only JSON export and a typed-phrase reset exist; the spend ledger and held reservations survive a reset; active briefing runs block it; other owners are untouched. Real deletion was never run during development. Earlier backups and export files are not deleted by it. |
| Contrast and keyboard | PASS (measured, synthetic data) | See docs/DESIGN_SPEC.md section 6 and `tests/journey/contrast.spec.ts`. Screen reader behavior was not tested. |
| Owner visual signoff | NOT DONE | Screenshots exist locally; the owner has not reviewed them. |
| Real-owner use (7 days) | NOT RUN | No real CV or listing has been used. |
| Real-job evaluation | NOT RUN | The harness and worksheet exist; there are no owner labels. |

## C. Stop conditions
Do not widen use if any of these appear: a definite must-have violation in "worth reviewing", an unsupported claim in a draft, evidence that cannot be traced to a confirmed fact, a stale review not flagged, cross-owner data, a leaked secret, or spend that the guard did not stop.
