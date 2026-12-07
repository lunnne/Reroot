# REROOT — Development roadmap
v0.1 · quality-first 14-day target, extend if needed

The owner wants to start job searching immediately and is willing to spend longer on stability. Target first useful vertical slice by Day 2–3, not 14 days of waiting. Day numbers are development days, not promises or challenge deadlines. Keep a working build at every milestone. No features marked done without validation.

## Milestone 0 — Day 1: foundation
- Review these specs; agree unresolved assumptions. Create private repo (owner approval), scaffold React/Vite Worker with current official CLI and Hono. Configure strict TS, lint/test scripts, env example, gitignore, local D1 migrations, basic auth boundary and nonpersonal fixture.
- Implement real minimal editorial shell and `/api/health`; build and local smoke. Check Cloudflare resources/Access domain, OpenAI project credentials and provider terms; no secrets in chat. Verify actual model access and pricing; implement initial budget guard before any paid call.
- If possible, add manual real job text input and deterministic validation. Do not block on external credentials. Deploy only after explicit approval and auth tests. Deliver local working app, status, commands and blockers.

## Milestone 1 — Days 2–3: useful vertical slice
- Editable career profile, verified experience/skill evidence, simple interview proposals; manual pasted job, requirement extraction, grounded match, save/dismiss, source status and cost logging.
- Establish atomic budget reservations and reconciliation before enabling paid extraction or matching. Prove the manual path before adding automated discovery.
- Exit: actual owner can analyze a real job, inspect evidence, open original and save it; result persists after reload; tests run. Begin using it to apply manually.

## Milestone 2 — Days 4–6: search and application
The first Arbeitnow page adapter was brought forward into Milestone 1 at the owner's request. Start the next phase with real-job acceptance and labeled examples. Broader discovery and application tracking remain in this milestone.
- Evaluate a licensed connector (Arbeitnow candidate) for bilingual discovery, deduplication and a real shortlist. Add further sources only if licensing permits and measured coverage improves. Implement verification states, versioned ranking, hard filters, feedback and application tracker/draft.
- Exit: source errors disclosed, no invented jobs, useful shortlist measured against first labeled examples, actual application workflow tested.

## Milestone 3 — Days 7–9: growth and scheduled operation
- Aggregate skill gaps with denominator; concrete language/technical tasks; confirmable preference proposals. Implement Workflow checkpoint/retry, local-day scheduling, one active run, usage reservations and daily briefing archive.
- Exit: scheduled and manual run work; failure/retry/budget tests pass. No automatic external submissions.

## Milestone 4 — Days 10–11: design and exploration
- Refine editorial page layouts and mobile, accessible controls, empty/error states. Basic Career Atlas only if search quality stable; otherwise defer. UI owner review with screenshots and real data.
- Exit: useful workflow is easy to navigate, design not generic, mobile tests pass.

## Milestone 5 — Days 12–14+: evaluation and private release
- Build golden dataset, compare baseline and model versions, tune; test auth/isolation, cost concurrency, backups, recovery, export/delete; document known limits.
- Keep using daily for at least 7 days; extend timeline if release gates fail. Private deploy after approval and anonymous denial checks. Tag v1.0 only after required gates pass. No open signup.

## Day 1 decision register
| Decision | Status |
|---|---|
| Cloudflare Workers Paid | owner confirmed subscription; actual account bindings/quota not checked |
| React/Vite/TypeScript/Hono, D1, Workflows | proposed architecture, verify compatibility locally |
| Korean UI, German/English postings | proposed from previous discussions |
| Berlin/Germany first market | proposed default; owner confirms exact search conditions |
| $20/month target, $30 cap | proposed/agreed planning range; configure exact limits before API use |
| Design tokens / editorial Atlas | proposed, owner visual approval pending |
| Job provider / model choice | not finalized; terms and empirical quality tests first |
| Existing repository / domain | unknown; no repo or Cloudflare changes made |

## Future beta gates
Invite only, isolated data and tested access, cost telemetry, provider permission for multi-user and commercial use, privacy/legal assessment, support process and clear terms. No billing or public release until explicitly approved. Reassess D1 capacity and data portability using actual load, not speculative microservices.
