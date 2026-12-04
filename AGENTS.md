# REROOT — Coding agent instructions
Version: 0.1 · 2026-12-04 · Planning baseline

## Mission
Build a private, production-usable AI career navigation workspace for a person changing careers in Germany. Discover transferable skills, find verified opportunities, and connect market evidence to purposeful growth. Built for one; designed for many. Never equate a demo with a working product.

## Read before implementation
- `docs/PRODUCT_SPEC.md`: scope and user workflows.
- `docs/ARCHITECTURE.md`: runtime, interfaces and dependencies.
- `docs/DATA_SCHEMA.md`: schema, ownership and invariants.
- `docs/AGENT_SPEC.md`: decision rules and AI contracts.
- `docs/DESIGN_SPEC.md`: bespoke editorial UI.
- `docs/SECURITY.md`: privacy, authorization and spend controls.
- `docs/EVALUATION.md`: quality gates and test cases.
- `docs/ROADMAP.md`: milestones and stop conditions.

## Non-negotiable rules
1. Do not invent job listings, employer facts, candidate experience, salaries, eligibility, or API success. Unknown means unknown. A score is never a probability of employment.
2. Implement a working vertical slice before expanding. Start with pasted real job text + verified user evidence → match → saved result. No production mock data, fake counts or fake success states. Fixtures are clearly marked and restricted to tests/dev.
3. TypeScript strict mode, Zod at boundaries, parameterized SQL, explicit ownership. Never accept a client-supplied user ID as authority. Validate Cloudflare Access JWT on server. No secret or personal data in Git, logs, public assets or prompts used for web search.
4. Provider calls live on the server. No model may directly write database records, execute arbitrary URLs or send applications. Validate proposed outputs and evidence references before committing. Profile changes require user confirmation. No automatic external submissions.
5. Prefer deterministic logic for filters, deduplication, scoring, scheduling and budgeting. Use LLM for semantic extraction, interpretation and drafts. Do not add a multi-agent framework, vector DB or another cloud merely to make the architecture look sophisticated.
6. All AI calls pass one budget guard. Default $20/month target, $30/month application hard cap; no automatic paid upgrades. Fail closed if usage/pricing cannot be accounted for. See SECURITY for reservations and uncertain requests.
7. Write a migration for schema changes. Keep local, staging and production resources separate. Never run destructive production commands, publish publicly, configure billable resources or deploy without the owner's explicit approval. Do not ask for raw API keys in chat; provide secure secret setup commands.
8. Tests are part of every feature. Run typecheck, lint, unit/integration tests, and relevant Playwright checks. Report exact commands and failures; no claims about tests not run. Do not weaken tests to hide defects.
9. Keep UI Korean-first, original job text German/English, source evidence accessible. Respect design spec; no generic dashboard card walls. Ensure keyboard accessibility and mobile layout.
10. At each milestone update README with setup, current status, known limitations, and next step. Record significant architecture decisions with rationale. Do not silently change agreed scope, data providers, pricing or permission policies.

## First implementation instruction
Use the owner-designated private GitHub repository as the canonical source for Desktop and Cloud. Read PROGRESS.md and DECISIONS.md at kickoff. Resolve paths from the checkout or module location. Keep machine-specific state and real environment values out of Git.

At each milestone, update PROGRESS.md with verified outcomes, limitations and the next task. Record significant decisions and rationale in DECISIONS.md. Run the shared verification command, inspect the staged diff for secrets and personal data, and commit the milestone with its documentation. Follow the owner's remote push and deployment instructions separately.

Use README.md's kickoff prompt. Work only on Milestone 0/1 first. If credentials or platform access are missing, build the local path and report the blocker explicitly. Do not implement all future milestones at once.
