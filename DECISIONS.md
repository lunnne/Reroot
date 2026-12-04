# Decision log

## Milestone 0

| Decision | Rationale |
|---|---|
| Use one owner-designated private GitHub repository for Desktop and Cloud | Both environments can start from an identifiable Git revision. Use separate branches for simultaneous work and integrate through the same repository. |
| Pin Node and npm, commit the lockfile and apply LF line endings to text | Installation and checkout behavior are reproducible on Windows and Linux. Use the same verification script on both platforms. |
| Keep generated bindings, local D1 state, browser artifacts and credentials outside Git | Each checkout can rebuild these locally. Build and test require no provider credentials. Keep live provider keys server-side in the target environment's secret store. |
| Let Playwright start and close Vite through its Node API | Browser checks can own the preview lifecycle without operating-system-specific process-tree commands. |

The [Milestone 0 review](docs/MILESTONE_0.md) records architecture, authentication, budget and matching decisions.
