# Decision log

## Milestone 0

| Decision | Rationale |
|---|---|
| Use one owner-designated private GitHub repository for Desktop and Cloud | Both environments can start from an identifiable Git revision. Use separate branches for simultaneous work and integrate through the same repository. |
| Pin Node and npm, commit the lockfile and apply LF line endings to text | Installation and checkout behavior are reproducible on Windows and Linux. Use the same verification script on both platforms. |
| Keep generated bindings, local D1 state, browser artifacts and credentials outside Git | Each checkout can rebuild these locally. Build and test require no provider credentials. Keep live provider keys server-side in the target environment's secret store. |
| Let Playwright start and close Vite through its Node API | Browser checks can own the preview lifecycle without operating-system-specific process-tree commands. |

The [Milestone 0 review](docs/MILESTONE_0.md) records architecture, authentication, budget and matching decisions.

## Milestone 1

| Decision | Rationale and consequence |
|---|---|
| Use owner-scoped D1 records with validated JSON and atomic revision checks | The same implementation handles local and private hosted records. A stale browser must refresh before saving. A dedicated row per opportunity preserves the source and review together. |
| Parse text PDFs in the browser and confirm individual CV excerpts | Original files stay on the device. AI extraction is an explicit action that sends supplied text to the provider. Scans require pasted text. |
| Keep career facts, interpretations and hypotheses distinct | Users confirm facts. Every selling point cites evidence. Uncertain career directions and unverified listings cannot establish eligibility. |
| Derive the manual review from quoted lines and explicit user decisions | A bilingual phrase match suggests candidate evidence. Only a reviewed link to a confirmed fact supports a positive requirement decision. Profile edits invalidate previous reviews. |
| Introduce one read-only Arbeitnow adapter in M1 | The owner requested live German-market leads in this slice. One bounded attributed feed page supports local filtering. The application stores user-supplied snapshots privately and leaves shared redistribution for a licensing review. |
| Gate every paid call through a single D1 ledger | Model availability, operator-verified rates, atomic reservations and conservative treatment of uncertain outcomes bound spend. No default live model or paid task is enabled. |
| Use an explicit loopback development mode | The owner can exercise the entire journal before provisioning Access. The built artifact uses production authentication. |

## Milestone 2A

| Decision | Rationale and consequence |
|---|---|
| Paginate Arbeitnow with at most 3 sequential requests built locally as `?page=N` | The documented contract is `?page=` with `links.next` and `meta.current_page`. The free API asks users not to abuse it. We never fetch a provider-supplied URL. `links.next` only signals continuation and must be the same HTTPS host, path and exactly page N+1. Anything else stops the search with an explicit reason. Commercial use needs the provider's agreement, which the owner has not sought. |
| Cap deadline, bytes and records | 25 s overall (10 s per request), 4 MB per response, 8 MB total, 300 records. Later-page failures keep earlier results and are labelled partial. A first-page failure stays a source error. |
| Rank deterministically; keep AND filtering | Every query word must appear (substring) in title, company or description, in umlaut-expanded or folded spelling. Order: most query words in the title, then weighted score (title whole word 30, title substring 15, company 8/4, description 3/1, phrase bonus), then newer `created_at`, then provider order. Ranking never widens the match set. Limitation: `C#`, `C++` and `.NET` lose punctuation, and there is no synonym or stemming support. |
| Deduplicate by slug or canonical URL, never by title | Listings are not merged unless they share a provider ID or a canonicalized URL. Nothing is stored; results stay in the browser response. |
