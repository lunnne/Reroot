# REROOT — Visual and interaction design
v0.3 · Personal Career Operating System · sections 8–9 supersede the D1 visual direction (PR #58 senior design review); sections 1–7 remain for history, security and release gates unchanged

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

## 6. Implemented in Milestone 4A
- Tokens live as CSS variables in `src/web/styles.css`: paper #F4F1E8, ink #252923, forest #344D40, moss #B3BD96, clay #BB674D; text-safe muted #4D5749 and clay text #8A4630. System serif (Georgia, Korean serif fallbacks) for headings, system sans for UI; no fonts loaded.
- The Daily landing (`Daily.tsx`) is the default page: lede, status block with left-rule statements, two-column body (shortlist | actions and growth) that stacks below 768 px, and a limitations note. Status is always text.
- Navigation is an underlined text row that wraps; skip link, 3 px focus outline, 44 px minimum controls, reduced-motion media query.
- Not done: Career Atlas, filter sheet on mobile, contrast measured with a tool, redesign of the long research form.

## 7. Contrast, focus and visual findings (Milestone 4B)
Measured on 2026-12-08 against the built UI with synthetic data. Reproduce with `REROOT_TEST_PORT=4290 npx playwright test --config playwright.journal.config.ts contrast`; the audit reads each visible text element's computed colour and effective background, skips disabled controls (WCAG 1.4.3 exempts inactive components), and uses 4.5:1 for normal and 3:1 for large text (>= 24 px, or >= 18.66 px bold).

| Pair | Ratio | Criterion |
|---|---|---|
| Ink #252923 on paper #F4F1E8 | 13.09 | text, AA 4.5 |
| Muted #4D5749 on paper | 6.70 | text |
| Clay text #8A4630 on paper | 6.20 | text |
| Forest #344D40 (links, nav) on paper | 8.15 | text |
| White on forest (buttons) | 9.20 | text |
| Forest on quiet-button hover #E8E4D6 | 7.23 | text |
| Status text #3F493B on paper | 8.35 | text |
| Focus outline #964928 on paper, 3 px | 5.67 | non-text 3:1, focus appearance |
| Input border #748272 on #FFFDF6 | 3.98 | non-text 3:1 |
| Moss #B3BD96 rule on paper | 1.75 | decorative only |

Lowest measured rendered text ratio per screen was 6.2:1 (Daily) and 6.7:1 (the other seven screens). The moss left rule beside status lines and the nav hover underline are decorative: every status is also stated in words, so WCAG 1.4.11 does not apply to them. Disabled buttons keep 62% opacity and are exempt, but they are hard to read; this was left as is.

Concrete defects found by looking at the screenshots and fixed:
1. Nav tabs turned dark green with dark text on pointer hover, because the generic `button:hover` rule out-ranked `nav button`. The text was unreadable under the pointer. Fixed in `styles.css`; the audit now hovers tabs and quiet buttons and fails on the old CSS (verified by running it against the previous stylesheet).
2. Checkboxes were the browser default of about 13 px in browser blue. They are now 1.4 rem in the forest colour inside the existing 44 px label. A test checks size, label height and colour.

Visual findings left unfixed (no broad redesign): the research screen is one long column with full-width form controls at 1440 px; the owner's "기록을 저장했습니다." status line sits above the navigation and shifts it down by one line; a long vacancy title makes the "공고 검토 열기" button a full-width dark block on mobile; very long German compounds break mid-word at 360 px (no overflow); the time input shows the browser's own locale format; the preparation fieldset legend is drawn on the border line.

Not measured: screen reader output, Windows high-contrast mode, 200% zoom and 400% reflow, and touch behaviour on a real phone. Owner visual signoff is still required.

## 7. Screens for the realigned capabilities (planned, not built)
These extend sections 3 to 5. They keep the editorial language, the Korean-first text with original German or English quotes, and the rules that statuses use words and every action has pending, error and success states. No screen invents numbers; empty states say what is missing.

| Screen | Design | Essential interactions and rules |
|---|---|---|
| Identity interview and evidence (C1) | A conversation-free page: the current probe as a heading with the reason it is asked, the owner's answer field, and beside it the proposals drawn from the answer, each with a word label (확인한 사실, 해석, 지향, 아직 모름) and the owner's own sentence quoted above it | confirm, correct, reject, answer the follow-up; the original quote is always visible; an unconfirmed item is visibly excluded from application text; no sensitive-trait prompts |
| Market and role families (C2) | A research table per role family: label, German and English terms (confirmed or proposed), sample of distinct jobs with date range, requirement list with kind and exact quote | edit terms and skill mapping, move a job between families, see denominator, numerator and limits beside every figure; "예시만 표시" when fewer than 5 jobs; no real-time wording |
| Connections (C3) | One chain per row read left to right on desktop and top to bottom on mobile: evidence → skill → requirement → role → selling point, then rationale, strength word, limit, contradiction, next verification | confirm or reject a link; stale links shown with their old text and a reason; a text list is the primary view, any diagram is secondary |
| Navigation (C4) | Two columns on desktop, two tabs with a persistent summary on mobile. Forward: role families, then vacancies grouped 지금 지원 가능, 보완 후 확인, 아직 이름. Backward: pick a target role, then requirements with confirmed gaps and the plan | role potential never shares a row style with vacancy readiness; blockers and unknowns listed first; both directions reachable without losing place |
| Growth roadmap (C5) | A weekly list, not a progress dashboard: each task with the requirement quotes it serves, minutes, what counts as demonstrated, resource with the source link and who verified it | edit effort and interest, reject a task, mark done; completing shows "기록됨 — 역량은 근거를 추가해야 확인됩니다"; the apply-while-learning list stays visible |
| Application Studio (C6) | Three regions on desktop: left the target requirements and linked evidence, centre the editable document in a live preview that matches the export, right the why-panel for the selected phrase. On mobile the regions become sections with a sticky "편집 / 미리보기 / 근거" switch | edit anywhere; placeholders highlighted and counted; version list per application with open and compare; export button produces the clean PDF without the why-panel; keyboard-reachable everywhere; confirm before leaving with unsaved edits |
| Document print layout | A separate print stylesheet: single column, real headings and lists, system serif or sans, no tables for layout, no text in images, no icons carrying meaning, standard section names (Berufserfahrung, Ausbildung, Kenntnisse, Sprachen in German; Experience, Education, Skills, Languages in English) | the browser's print-to-PDF yields selectable text in reading order; the exported text is what the preview shows; Korean UI chrome never prints |
| Career Atlas (C7) | After S3 and S4 have real data. Text list first, SVG network second | every node has a keyboard-reachable text equivalent; no graph-only interaction; owner reviews screenshots with real data before polishing |

Document typography for the CV is chosen for readability and ATS, not for atlas styling. Long German job titles, long employer names and Korean text must be tested in the preview at 360, 390, 768 and 1440 px.

## 8. Direction v2: Personal Career Operating System (PR #58)
Supersedes the beige/rule-heavy "printed magazine" look of section 1 and the D1 prototype. Owner visual signoff is still required. Exploration and trade-offs: `docs/design-explorations/README.md`; implemented screens: `docs/design-revision/`.

**Character.** A calm, precise, contemporary workspace with selective editorial typography. One motif: dots joined by a path (evidence → skill → requirement → role), used in the rail, the first-use steps and the Atlas concept. No shadows, gradients, stock illustration, ornamental charts, external fonts or remote assets. Icons are local inline SVG (`src/web/icons.tsx`).

**Information architecture.** Five destinations. Every page, action and state is kept; nothing was removed.

| Destination | Pages (button names unchanged) | Notes |
|---|---|---|
| 오늘 | 오늘의 브리핑, 커리어 브리핑 | Today is the default. The briefing archive is secondary. |
| 나의 경험 | 경력 노트, 인터뷰, 강점과 진로 | |
| 탐색 | 공고 연구, 커리어 지도 | Connections still live on the 성장 탐색 page until the D2 split (owner decision 2). |
| 성장 | 성장 탐색 | Growth, Market, Connections and the plan. |
| 지원 | 지원 관리, 서류 작성 | 서류 작성 still stacks five studios until D2. |
| (secondary) | 내 데이터 | Rail footer on desktop, top bar on mobile. |

**Shell.** Desktop (≥ 960 px): a 232 px rail lists the destinations with their pages, a filled dot marks the current page, then a main canvas up to 72 rem. Mobile (< 960 px): a 52 px top bar (wordmark, 내 데이터), a sub-menu of chips for the active destination, and a fixed bottom bar of five destinations (≥ 44 px targets, safe-area padding). Page state (open review, unsaved edits inside a page) is preserved exactly as before; navigation only switches the page.

**Tokens** (`src/web/styles.css`, `:root`): canvas #F6F6F3, surface #FFF, ink #1A1F1C, muted #555D57, line #E2E3DC, forest #244A3C (accent and primary action), forest-soft #E6EFE9, moss #7A9A63 (decoration only), clay #9C4A32 (gap, due, warning text). Type: system sans for UI, Georgia/Noto Serif KR only for page titles; 14/15/18 px steps, 1.6 line height. Space 4/8/12/16/24/32/48. Radius 6 px (pills 99 px). Focus: 3 px #8F4326 ring, 2 px offset. Layout: rail 232, top bar 52, bottom bar 60, measure 72 rem.

**State vocabulary** (word always, shape and colour reinforce): 확인 (confirmed, forest fill), 가설 (hypothesis, dotted), 모름 (unknown, dashed), 공백 (gap, clay), 오래됨 (stale, clay text with the reason). Classes `.tag-confirmed/-gap/-unknown/-hypothesis`.

**Component recipes.** Primary action: one filled forest button per view. Secondary: outlined `quiet` or underlined `text-action`. List row: title, one meta line, optional tag, hairline separators, no card per row. Surface: white, 1 px line, 6 px radius, at most a few per screen. Status line: a reserved, polite live region above the content.

**Today.** Date and title; one next-step panel with the only primary button (computed from the owner's own records, never a prediction); real saved jobs, due actions and accepted learning tasks; progress only as "n of m accepted tasks completed"; briefing status as a quiet secondary block. The first-use view lists three steps from real counts. The limitation sentence stays next to the shortlist and the privacy sentence in the first-use panel.

**Responsive rules.** Test 375, 390, 640 (200 % zoom of 1280), 768, 1024, 1440. No horizontal scroll except explicit data tables with a list alternative. Primary action inside the first 375×812 screen for the empty and populated Today.

**Copy rules.** Korean first; original German or English titles and quotes keep `lang`. One sentence per state; say what is unknown. Never "match score" language; a label is never a probability. Safety disclosures sit at the decision they concern (shortlist, confirmation, send/copy), not in a page-top block. No weakened confirmations.

## 9. D2 rollout (after owner signoff of section 8)
Research split view with contextual evidence, one-studio-at-a-time document selector with preview and on-demand provenance, guided My Story, Growth, tracking, the 성장 탐색 split, Atlas path layer (real-data activation is a separate gate). Each is its own bounded change.


## 10. Visual identity v2 — lavender-indigo (issue #59, PR #58; owner signoff pending)
This section supersedes the visual direction of sections 1–2 and 8–9 (forest/beige/serif journal). Functional, privacy and security rules are unchanged. Prototype: `docs/design-lab/v2/` (synthetic, static, no dependencies). Production UI is not changed until the owner signs off.

**Character.** A premium, soft and fluid AI career workspace: cool lavender-indigo, soft blue ambient light, layered white surfaces, 10–20px radii, fine borders, restrained violet-tinted shadows. Motif: *dot → path*. Evidence, skill and requirement dots joined by lines that mean real connections (draw-in only when the shown state changes).

**Tokens** (`v2.css :root`). Canvas #F7F8FC · surface #FFFFFF · ink #171A24 · muted #5C6375 (5.66:1 on canvas) · primary #5B4AE6 (white text 5.89:1; starting point #6D5EF5 gives 4.6:1 and is kept for focus/decoration) · secondary #8EA3FF (decoration only) · soft #EEF1FF · primary text #4033C2 (7.55:1 on soft). Gradients: hero only, #4A3BD0 → #5B4AE6 → #6470F0, white text only over the first two stops (7.43:1, 5.89:1).
Semantic states (each has a text-safe foreground, a soft background and a graphic mark; all marks ≥3:1 on white): confirmed green #0B6B4A/#E4F6EE/#1FA774 ● · hypothesis violet #5136BF/#EFEBFF/#7C5CF0 ◐ · gap amber #85470A/#FFF1D9/#C06F00 ▲ · stale red #A12B35/#FDE9EB/#D8404F ◷ · unknown neutral #464D60/#ECEEF5/#7C8499 ○. State is always shown by shape, word and line style, never colour alone. Unknown is not a gap.
**Type.** System sans stack with Korean/German/English fallbacks (`ui-sans-serif, system-ui, Apple SD Gothic Neo, Noto Sans KR, Malgun Gothic…`). Display 26–38px/750, section 19px/700, body 16px/1.6, small 13–14px. `word-break: keep-all` for Korean. Proposed self-hosted font (needs separate approval, nothing downloaded): Pretendard Variable (SIL OFL 1.1).
**Space and shape.** 4/8/12/16/24/32/48; radius 10/14/20 (hero 24); targets ≥44px.
**Motion.** 200ms `cubic-bezier(.2,.7,.2,1)` for hover, focus, selection, filters; 240ms for drawer/sheet and the progress bar; 320ms one-time path draw-in. Transform and opacity only, no perpetual animation, no layout jump. `prefers-reduced-motion` removes all transitions and animations (tested).
**Controls.** Primary/secondary buttons, chips (toggle with `aria-pressed`), segmented control, state tag, node card, drawer (right panel ≥860px, bottom sheet below; Esc closes, focus returns to the opener, Tab is kept inside), confirm box (two steps: ask → explicit confirm/cancel).

**Signature screens (one fixture, one system).**
- *Today*: one evidence-derived insight (counted from the fixture, with its disclaimer) and one next action in the hero; a 3-step Evidence → Skill → Requirement path for the chosen posting; three small actions whose progress bar changes only when a checkbox changes. Empty state is a welcome with a clear first step and no fabricated numbers.
- *Career Atlas*: four columns (evidence, skill, requirement, posting) with line styles for status, filters by status, zoom/fit/pan, keyboard arrows, a text list alternative (default on small screens) and a context drawer with exact source, why, limitation and an explicit confirm step for hypotheses.
- *Application Studio*: one document at a time (Lebenslauf or Anschreiben), editable fields, evidence-gated item list (hypothesis and stale items are disabled), sentence suggestions from confirmed evidence only with an explicit confirmation, live German A4 preview, posting/evidence drawer, mobile edit/preview tabs that keep edits. Export is shown disabled; production print/ATS export is unchanged.


## 11. Quiet Intelligence token update (issue #60 Phase A; supersedes the lavender values in §10; owner signoff pending)
canvas #F8F9FC · surface #FFFFFF · ink #202431 · muted #626B7C · line #E4E7EE · mist #F0EFF8 · primary #635C9E (white text 5.91:1) · primary-ink #4F4888 · focus #7A74B5. State colours: confirmed #1C9A6C, hypothesis #5B7FB8 (dashed), gap #C06F00, stale #D8404F, unknown #7C8499, each with a glyph and pattern. No gradient hero, no ambient wash, no coloured shadows; indigo only for primary action, selection, progress and focus.

## 12. Explore and Atlas patterns (issue #61)
List/detail: below 960 px a pane switcher (`aria-pressed` buttons) shows one pane at a time with a back button; from 960 px list/add and detail sit side by side. Unsaved edits are compared with the stored record and never dropped without an inline confirmation. State is a word first (충족, 부분 충족, 확인 필요, 차이) with a left border as a secondary cue. Detail panels are nonmodal: focus moves in, Escape returns to the opened row, no focus trap, no scrim. Transitions are 200 ms ease and disabled under `prefers-reduced-motion`. The Atlas visual layer stays synthetic-only.

## 13. Studio pattern (issue #62)
One studio at a time with a picker (`aria-pressed` buttons); inactive studios are hidden, not unmounted. Document studios use editor + live A4 preview + context: side by side from 1100 px, one view at a time below. The preview reuses the print renderer, is `no-print`, never shows provenance or private evidence, and scales by transform inside a scroll frame (fit or 100%). Document status is a word chip (저장하지 않은 / 저장됨 · 초안 / 저장됨 · 검토 완료 / 현재 기록과 맞지 않음). Destructive context changes with unsaved edits need an inline confirmation. Transitions 200 ms, none under reduced motion.
