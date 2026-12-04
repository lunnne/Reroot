# Milestone 0 review and decisions

## Foundation

A single Worker serves a React/Vite SPA and a Hono API. Cloudflare's Vite plugin supplies the same Worker runtime model in development and preview. Keep the web and Worker entry points separate within one package. Add feature folders as their first callers arrive. The shell uses system fonts and the design specification's paper, ink, and forest colors.

Force both `/api` and `/api/*` through the Worker before SPA fallback. The health endpoint follows the same Access and D1 membership checks as future private routes. The verifier pins RS256 and the configured issuer and audience and requires subject and expiration. It retrieves keys only from the configured Cloudflare Access team host. Verify account policy, JWT key rotation behavior, and the custom hostname in private staging before release. Local UI development uses the static shell and the default failing API boundary.

The first migration implements only workspace membership, with a unique issuer and subject pair. Wrangler applies versioned SQL locally and generates the runtime binding types. Introduce Drizzle when the first feature requires a data repository and preserve this migration history. The config has a synthetic local D1 database ID and no remote resources. JWT tests generate fictitious identities in memory.

Use the pinned Node and npm versions with a single lockfile for Desktop, Cloud, and GitHub CI. Run the same checks on Windows and Linux. A clean private repository can adopt this layout without changing the app or requiring a deployment credential.

## Specification reconciliation

| Issue | Decision and verification |
|---|---|
| Kickoff scope and roadmap have different starting scopes | The active request stops at Milestone 0. Defer manual job capture and matching to Milestone 1. |
| Milestone 1 lists a connector alongside manual capture | Ship and verify the manual evidence-to-saved-match path first. Review terms and test live accuracy before enabling a connector. |
| The roadmap previously scheduled usage reservations after AI-assisted features | Move the first atomic reservation and reconciliation guard ahead of the first paid request. Billing periods use UTC, and scheduled discovery uses Berlin local dates. |
| Source verification differs from user confirmation | Preserve separate provenance. Manual pastes are private, user-supplied listing snapshots. User-confirmed career evidence is a factual claim by the user. An active vacancy requires a separate source observation. |
| Logical match uniqueness leaves version dimensions implicit | Before implementing matches, pin and include owner, job, profile version, job snapshot hash, and rubric/config versions in the result identity. Validate owned references on writes and enforce composite foreign keys where the row model allows them. |
| The readiness bands allow a required gap in Stretch | Keep a known gap visible and disallow Ready now when any mandatory gate is unmet or unresolved. Label Stretch separately from an eligibility determination. |
| Global spend and isolated environments may conflict | Use separate provider projects or implement a shared approved cap before both environments can call the same paid project. Never reserve via a read-then-write sequence. Test concurrent updates, timeouts, retries and rollover. |
| SPA navigation can skip Worker code | Set Worker-first API paths and test direct navigation against the built preview. Protect the entire deployment hostname with Access before private use. |

## Implementation sequence

1. **Milestone 0** builds the local Worker foundation and verification pipeline.
2. **Milestone 1** persists confirmed evidence and manually pasted job snapshots, then produces an evidence-linked result that survives reload. Begin with deterministic validation and matching rules. Gate model use on a bounded budget ledger and usage accounting tests.
3. **Milestone 2** evaluates a licensed connector, verifies source status, and adds ranking, explicit feedback, and application tracking.
4. **Milestone 3** adds evidence-backed growth and scheduled operation with leases, idempotency, and retry/reconciliation tests.
5. **Milestones 4–5** refine interaction and evaluate relevance, privacy, cost, recovery, and real usage before approval for private release.

Cloudflare account, Access configuration, data location, provider permissions, model availability and pricing still need verification. No live provider assumptions are required for local development.

## Platform references

- [Cloudflare Vite React and API tutorial](https://developers.cloudflare.com/workers/vite-plugin/tutorial/)
- [Cloudflare Workers best practices](https://developers.cloudflare.com/workers/best-practices/)
- [SPA and Worker-first routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/)
- [Cloudflare Access JWT validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
