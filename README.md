# REROOT

REROOT is a private career navigation workspace for immigrants changing careers in Germany. The Korean interface preserves German and English source material. The first release is for one owner, with explicit ownership in the data model.

## Milestone 0

The foundation contains a React editorial shell, a Hono API on Cloudflare Workers, and a local D1 migration for workspace membership. The shell can be opened locally without credentials. A request to the API requires a valid Cloudflare Access JWT and a provisioned membership. No local authentication bypass is implemented.

## Development in Codex Desktop or Codex Cloud

Use Node.js 22.23.2 and npm 11.21.3. In Codex Desktop, open this folder and use the Windows shell. In Codex Cloud, connect the authorized private GitHub repository and configure its setup to use the Node version in `.node-version`. Both environments use the same commands from the repository root.

Use [lunnne/Reroot](https://github.com/lunnne/Reroot) as `origin` for every checkout. Confirm private visibility before publishing project commits. Start parallel work on separate branches from the same shared baseline. At handoff, record progress, decisions and test evidence in the milestone commit. Switch environments using the branch and commit published to the private remote.

For Codex Cloud, set the Linux environment setup command to `bash scripts/setup-cloud.sh`. The setup phase needs package network access and a Linux image with Chromium system dependencies or permission to install them. It installs the pinned npm toolchain, locked packages and Chromium. Run `npm run verify` in the task phase. Use empty Access settings and keep provider credentials out of build and test environments.

```sh
npm install --global npm@11.21.3
npm ci
npm run db:migrate:local
npm run dev
```

Open [the local workspace](http://127.0.0.1:5173) on the machine running the server. In Cloud, use the task environment's browser or run the browser checks below. The server binds to loopback. Local D1 state is under `.wrangler/state` and is specific to the machine.

```sh
npx playwright install chromium
npm run verify
```

On Linux images that need Chromium system libraries, use `npx playwright install --with-deps chromium`. The browser tests start a dedicated Vite preview on port 4175. Run them with empty Access settings to exercise the default local boundary.

If the managed shell cannot stop the preview subprocess, start it separately with `npm run preview -- --port 4175` and set `REROOT_TEST_REUSE_SERVER=1` for the test command. Set `REROOT_TEST_PORT` when using a different preview port.

## Repository layout

- `src/web` contains the Korean workspace shell and editorial styles.
- `src/worker` contains the API and Access verification.
- `migrations` contains versioned D1 SQL.
- `tests` contains JWT verification and built-app browser checks.
- `.github/workflows/ci.yml` verifies Windows and Linux without cloud credentials or a deployment.
- `docs` contains the product specifications, milestone review, and test report.
- [PROGRESS.md](PROGRESS.md) tracks milestone outcomes, verification and outstanding work.
- [DECISIONS.md](DECISIONS.md) records accepted choices and their rationale.

## Access and release status

The checked-in configuration is local. It has a synthetic D1 ID, disables workers.dev and preview URLs, and defines no deployed route. A future private release requires separate D1 resources, an Access-protected hostname, issuer and application audience configuration, membership provisioning from verified claims, and anonymous/alternate-route denial checks. Keep local settings in the ignored `.dev.vars`; start with `.dev.vars.example`. Do not put keys or personal data in Git, chat, logs, or public assets.

The GitHub workflow is ready for an authorized private repository. Repository creation, remote pushes, account verification, paid provider calls, and deployment require their respective access or approval. Cloudflare account settings and external provider access remain unverified.

Keep the tracked `.dev.vars.example` limited to setting names and empty values. Use an ignored `.dev.vars` for local Worker settings. Supply future staging and production provider keys through the corresponding Workers Secrets environment. Browser-exposed `VITE_*` variables must contain public values only.

## Codex kickoff prompt

Begin with AGENTS.md and all specifications under docs/. Follow the active milestone and record deviations. Start Milestone 1 with editable confirmed career evidence and a private pasted job. Validate and persist both before attempting a grounded, saved match. Require the budget guard before any paid call, with the $20 monthly target and $30 application AI cap. Keep the report in English in the repository and explain the plan and results in Korean to the owner.

See [the milestone review](docs/MILESTONE_0.md), [roadmap](docs/ROADMAP.md), and [test report](docs/TEST_REPORT.md).
