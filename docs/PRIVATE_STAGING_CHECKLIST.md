# Private staging checklist (NOT DONE)

Status 2026-12-09: **nothing below has been done.** No Access application, hostname, staging database or secret exists, and no hosted authentication has been verified. Creating any of it needs the owner's explicit approval. Local tests prove the Worker's checks, not Cloudflare's configuration.

## Resources (all new, never shared with local or production)
- [ ] Separate staging D1 database (EU jurisdiction if available and verified). Its ID goes into a staging-only configuration kept out of Git.
- [ ] A hostname for staging only. `workers_dev` and `preview_urls` stay `false` (the checked-in `wrangler.jsonc` already sets both).
- [ ] No route on a public hostname, no alternate worker route, no custom domain left open.
- [ ] Staging secrets (`ACCESS_ISSUER`, `ACCESS_AUDIENCE`, provider keys) set with `wrangler secret put` for the staging environment only. Never in chat, Git, logs or screenshots.
- [ ] Owner membership row created from the verified issuer and subject, not from an email address.

## Access application
- [ ] An Access application whose policy allows only the owner identity. No public bypass or "everyone" rule, and no service token unless needed.
- [ ] Issuer `https://<team>.cloudflareaccess.com` and the application's AUD tag copied exactly into the staging configuration.
- [ ] Session duration decided and written down.

## Denial checks to run on the hosted URL (record each observed result)
| Check | Expected |
|---|---|
| Anonymous `GET /` and `GET /api/journal` | Access login page, or 401 JSON from the Worker; no records |
| `GET /api/journal` with a token for another application's audience | 401 |
| Same with a token from another team's issuer | 401 |
| Valid Access user who is not a registered owner | 403 |
| The raw `*.workers.dev` hostname and any preview URL | Does not resolve or is denied |
| Any other hostname or route that reaches the Worker | Denied by Access or by the Worker |
| Cross-site `POST /api/journal/reset` and `/api/journal` | 403 |
| Missing `ACCESS_ISSUER` or `ACCESS_AUDIENCE` | 503, not open access |
| Response headers on `/api/*` | `Cache-Control: no-store` |
| Unknown `/api/x` path | JSON 404, not the HTML page |

The Worker-side checks in this table are covered offline by `tests/unit/access-routes.test.ts`. The hosted-side rows (Access policy, hostnames, routes) can only be observed on a real staging deployment.

## Before the first real record on staging
- [ ] Backup and restore of the staging database rehearsed with synthetic data ([BACKUP_RESTORE.md](BACKUP_RESTORE.md)).
- [ ] Export downloaded once and deleted; reset rehearsed on a synthetic owner.
- [ ] No AI key set, or only after the smoke protocol was approved and passed.
- [ ] Scheduled discovery stays off.
