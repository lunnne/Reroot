# REROOT — Design explorations for PR #58 (synthetic)

All material here is **synthetic**: fictional jobs and records, no real data, no network, no external fonts or assets. Open the HTML files directly in a browser (`?view=today|explore|studio|atlas`). Regenerate the PNGs with `CHROMIUM_PATH=<chromium> node scripts/capture-design-explorations.mjs` (omit `CHROMIUM_PATH` when Playwright's own browser is installed).

**Screenshot index with direct links to every concept screen and the real app: [SCREENSHOT_INDEX.md](SCREENSHOT_INDEX.md).**

| File | Concept |
|---|---|
| `concept-a-workspace.html` | **A. Structured neutral workspace**: compact left rail on desktop, bottom bar of five destinations on mobile, white work surfaces on an off-white canvas, master / detail / evidence panes. |
| `concept-b-editorial.html` | **B. Editorial discovery-led workspace**: slim top navigation, large display type, a vertical path thread (evidence → opportunity → growth) as the page spine, feature-and-feed discovery, margin-style evidence. |

Screens (`screens/`, desktop 1440×900 and mobile 375×812 for both): `today`, `explore` (job detail with a contextual evidence panel), `studio` (one document studio at a time, preview/edit, provenance on demand) and `atlas` (synthetic path concept with a text alternative). The Atlas pictures are concepts only; the real Atlas visual layer stays off for real data.

## Trade-offs

| | A. Structured workspace | B. Editorial discovery |
|---|---|---|
| Strength | Constant orientation: every page is one click away, list/detail/evidence fit the existing 11 pages and long forms. Mobile bottom bar keeps the primary action and destinations in thumb reach. | Distinctive and calm; the path thread makes "evidence → opportunity → action" visible; reads well for one decision at a time. |
| Risk | Closer to a conventional app shell; needs the dot/path motif and restrained type to stay distinctive. | Long forms, tables and the 11 dense pages do not fit a single reading column; the large type and spine use more height; top tabs hide sub-pages; mobile has no thumb-reach navigation. |
| Fit with "do not copy" and "no card walls" | White surfaces are used sparingly (4–6 per screen) and rows are lists, not cards. | Mostly rules and whitespace; fewest surfaces. |
| Cost to roll out | Shell is done; each page only needs list/detail refinements (D2). | Every page needs a re-layout before it looks right; high rework risk. |

## Recommendation: A, with three ideas borrowed from B

A implements the five destinations for the real, dense product and is already functional in this PR. From B we keep: the serif display title for page headings, the connected dot path in the empty state and rail, and the chain-style evidence panel in Explore.

## Owner decisions needed

1. **Shell:** approve A (rail + bottom bar) as the app shell, ask for B, or ask for a hybrid (A's navigation, B's Today page). Recommended: A.
2. **Where Connections live:** the spec places connections under Explore, but today they share the "성장 탐색" page with Growth, Market and the plan. Splitting it in D2 puts 연결 under 탐색 and keeps skills/plan under 성장. Recommended: split.
3. **Application Studio:** show one studio at a time (이력서, 지원 서신, 프로필, 면접 연습, 후속 메시지) with a selector, instead of the current five stacked panels. Recommended: yes, in D2, after shell approval.
