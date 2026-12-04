# REROOT — Visual and interaction design
v0.1 · The Career Atlas · independent editorial workspace

## 1. Art direction
The interface feels like a personal atlas and a contemporary independent magazine, not an enterprise admin panel. Themes: roots, connections, discovery, purposeful growth. Use a restrained editorial masthead, asymmetric grids, thin rules, generous whitespace, understated diagrams. Avoid copying any existing brand, and avoid the repetitive rounded cards, neon/AI gradients, glassmorphism, gratuitous KPI counters, default component-library look and generic motivational banners of a typical generated dashboard. No decorative images necessary. User has explicitly requested something visually different from their prior challenge dashboard; final visual direction needs owner review.

## 2. Tokens (proposed, test contrast)
- Paper #F4F1E8; Ink #252923; Forest #344D40; Moss #B3BD96; Clay #BB674D.
- Muted text use #566052 or darker on Paper; Clay and Moss are accent/diagram colors, not automatically accessible small text. Use darker variants for text/status after contrast test. Status always has words, not color alone.
- Display Latin: Instrument Serif (or Georgia fallback). UI: Manrope; Korean: Pretendard with system Korean fallback; mono data labels: IBM Plex Mono. Verify licenses, prefer self-hosted subset fonts, avoid remote font tracking. No font files committed unless licensed.
- Spacing scale 4/8/12/16/24/32/48/64 px. Desktop reading column max 72ch; generous gutters 32–64 px. Minimal corner radius (0–8px), subtle dividers, shadows reserved for overlays. Body 15–17px, line height 1.5–1.65. Korean display typography remains readable.
- Motion 120–200ms, reduced-motion support. Focus ring visible. Target WCAG 2.2 AA contrast; controls >=44px where practical.

## 3. Layout by screen
| Screen | Design | Essential interactions |
|---|---|---|
| The Daily | masthead/date/edition, lead story, ranked text-led shortlist, growth margin notes | run now, open source, inspect evidence, save/dismiss, archive |
| Discovery | research table/list with split detail pane on desktop, stacked detail on mobile | query, filters, verified/unverified toggle, manual paste, source status |
| My Identity | structured personal archive, evidence timeline, editable entries | interview, confirm/reject skills, edit constraints, export/delete |
| Growth | editorial annotated list, skill demand with denominators, small progress visualization | inspect source jobs, accept/complete tasks |
| Applications | clean list or compact columns, not KPI wall | status, notes, draft, copy/open source |
| Career Atlas (P1) | SVG evidence→skill→role network with quiet lines, highlighted selected node | accessible buttons/list, details and evidence, no graph-only interaction |
| Settings | form sections, plain cost table, audit list | budgets, schedules, model/source status, privacy controls |

Desktop 12-column editorial grid, horizontal nav and optional contextual rail; mobile <768px single-column, compact navigation, filters in accessible sheet. Do not make all screens share the same visual grid. No horizontal scroll except an explicitly scrollable data table with alternative mobile list. Use real content lengths including long German job titles; test 360, 390, 768, 1440 widths.

## 4. Detailed information hierarchy
Daily header: date in Europe/Berlin, last successful search timestamp, current run status, action `지금 탐색`. Lead: concise factual synthesis, not forced motivational copy. Each shortlist entry: title/company, city/work mode if known, fit band, one specific evidence→requirement connection, gap/unknown, provider & checked time, source link and save/dismiss. No score unless coverage supports it; label fit heuristic. Growth section: 1–3 tasks tied to job IDs. Empty state explicitly distinguishes no matches, no run, missing profile, and provider error.

Job detail: source metadata first; original-language quote with Korean explanation; tabs or sections for match, gaps, draft. Display confirmed vs proposed evidence. All data actions have visible pending/error/success states and persist after reload. Confirm destructive actions, offer undo for dismiss if feasible. No decorative nonfunctional controls.

## 5. Acceptance checklist
- First-screen design review with owner before polishing other pages; show real-data and empty states, not fabricated production numbers.
- Keyboard navigable; semantic headings, focus management for dialogs, labels and meaningful source links; no color-only statuses.
- Loading, zero results, partial failure, expired job, budget blocked, missing profile, offline/retry all have distinct messages.
- Source links open safely; app never embeds arbitrary HTML from listings. Korean interface, preserve German/English original titles and quotes.
- Screenshot desktop/mobile on real build; check clipping, long text, spacing and visual distinction from previous dashboard. UI polish is subordinate to search reliability, but basic design quality starts Day 1.
