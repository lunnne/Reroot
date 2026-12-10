# REROOT — Screenshot index (PR #58)

Everything here is **synthetic**: fictional jobs and records, no real data, no network, no external assets. Files live in this folder tree on branch `feature/design-ux-sprint`. All PNGs are real renders (Chromium): the concepts from the HTML files in this folder, the app screens from the running application with fictional records (`tests/capture/design-revision.spec.ts`).

## A. Concept A — structured neutral workspace (recommended)

| Screen | Desktop 1440×900 | Mobile 375×812 (image is 2×) |
|---|---|---|
| Today | [a-today-desktop](screens/a-today-desktop.png) | [a-today-mobile](screens/a-today-mobile.png) |
| Explore: job detail + evidence panel | [a-explore-desktop](screens/a-explore-desktop.png) | [a-explore-mobile](screens/a-explore-mobile.png) |
| Application Studio: one studio, preview/edit | [a-studio-desktop](screens/a-studio-desktop.png) | [a-studio-mobile](screens/a-studio-mobile.png) |
| Atlas path concept (synthetic, text alternative) | [a-atlas-desktop](screens/a-atlas-desktop.png) | [a-atlas-mobile](screens/a-atlas-mobile.png) |

## B. Concept B — editorial discovery-led workspace

| Screen | Desktop 1440×900 | Mobile 375×812 (image is 2×) |
|---|---|---|
| Today | [b-today-desktop](screens/b-today-desktop.png) | [b-today-mobile](screens/b-today-mobile.png) |
| Explore | [b-explore-desktop](screens/b-explore-desktop.png) | [b-explore-mobile](screens/b-explore-mobile.png) |
| Application Studio | [b-studio-desktop](screens/b-studio-desktop.png) | [b-studio-mobile](screens/b-studio-mobile.png) |
| Atlas path concept | [b-atlas-desktop](screens/b-atlas-desktop.png) | [b-atlas-mobile](screens/b-atlas-mobile.png) |

## C. The real app (recommended shell, revised Today)

| Screen | Desktop 1440×900 | Mobile 375×812 |
|---|---|---|
| Today, populated | [today](../design-revision/desktop/today.png) | [today](../design-revision/mobile/today.png) |
| Today, first use (empty) | [today-empty](../design-revision/desktop/today-empty.png) | [today-empty](../design-revision/mobile/today-empty.png) |
| Today, full page | [today-full](../design-revision/desktop/today-full.png) | [today-full](../design-revision/mobile/today-full.png) |
| Other pages in the new shell | `../design-revision/desktop/*.png` | `../design-revision/mobile/*.png` |

## Recommendation: A, with ideas from B

Rationale and trade-offs: see [README.md](README.md). In short: A fits the eleven dense pages and keeps every page one tap away; B is more distinctive for Today but long forms, tables and sub-pages do not fit one reading column, and mobile loses thumb-reach navigation. From B the real app takes the display title, the connected dot path and the chain-style evidence panel. Since the PM review, the dot path is a working element of Today: it is drawn only from the owner's own records (filled dot = a record exists, ringed dot = where to go next, hollow = later) and carries no score.

## Honest limits

The concept screens are static HTML; they are not wired to the app. The Explore split view and the one-studio-at-a-time Application Studio are concepts only (D2). The Atlas picture is a concept; the real-data Atlas visual layer stays off.
