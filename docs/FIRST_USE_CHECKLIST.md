# First-use checklist and release gates

Status date: 2026-12-08, commit after Milestone 4A. Values: **PASS** (observed in this repository's tests or by inspection), **FAIL**, **NOT TESTED**. Nothing here marks issue #1 complete. No gate below was exercised against a hosted environment, a paid model or a live provider.

## A. Before the first real record (owner actions)
- [ ] `git status` clean and `private/` ignored (`git check-ignore private/x` prints a rule).
- [ ] `npm run db:migrate:local` applied; server started with `npm run dev:journal` on a trusted machine only.
- [ ] You decided where private labels live (`private/evaluation/`) and will not paste real text into chat, issues or commits.
- [ ] You copied `.wrangler/state` before any migration of real data (restore NOT TESTED).

## B. Release gates
| Gate | Status | Evidence or what is missing |
|---|---|---|
| Local owner-scoped access | PASS (local only) | Owner IDs come from the server identity; unit and journey tests cover cross-owner reads and writes with synthetic users. |
| Production authentication (Cloudflare Access) | NOT TESTED | JWT verification is unit tested. No Access application, hostname, issuer or audience exists. Anonymous and alternate-route denial on a hosted URL is unverified. |
| Hosted staging and separate resources | NOT TESTED | No staging or production D1 database, hostname or secret exists. |
| Cost guard | PASS (unit tests, simulated accounting) | Reservation, uncertain-timeout and fail-closed behavior is unit tested with a stubbed provider. NOT TESTED with a real model, real pricing or a billing dashboard. |
| Paid AI quality and billing | NOT TESTED | No key was configured. Manual flows need no model. |
| Provider permissions | PARTIAL | README records that the free Arbeitnow endpoint was exercised separately; this milestone did not repeat it. The API asks clients not to abuse it and requests attribution. Adzuna is NOT VERIFIED live and needs a licence for commercial use. Scheduled discovery stays blocked because permission and retention are unresolved. |
| Source status | PASS (by design) | Every snapshot is labelled unverified; the assessment never reports a posting as open. |
| Scheduled operation | NOT TESTED | Local simulation only. No production cron or Workflow was configured. |
| Backup and restore | NOT TESTED | No procedure was run. A manual copy of `.wrangler/state` is the only local option; restore was never tried. |
| Export and deletion | PARTIAL | Per-record deletion exists. A full owner export is not implemented. |
| Contrast and keyboard | PASS (measured, synthetic data) | See docs/DESIGN_SPEC.md section 6 and `tests/journey/contrast.spec.ts`. Screen reader behavior was not tested. |
| Owner visual signoff | NOT DONE | Screenshots exist locally; the owner has not reviewed them. |
| Real-owner use (7 days) | NOT RUN | No real CV or listing has been used. |
| Real-job evaluation | NOT RUN | The harness and worksheet exist; there are no owner labels. |

## C. Stop conditions
Do not widen use if any of these appear: a definite must-have violation in "worth reviewing", an unsupported claim in a draft, evidence that cannot be traced to a confirmed fact, a stale review not flagged, cross-owner data, a leaked secret, or spend that the guard did not stop.
