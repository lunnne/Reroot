# REROOT — Design and UX audit (D1)
Issue #57 · 2026-12-10 · branch `feature/design-ux-sprint` · **owner visual signoff is a separate release gate and has NOT been given.** Nothing here is a final or approved UI.

All screenshots are of the real build with fictional, synthetic fixtures in a fresh temporary database (no real data, no secrets). Reproduce with `DESIGN_PHASE=before npm run capture:design` (current state) and `DESIGN_PHASE=after npm run capture:design`; output goes to `docs/design-audit/<phase>/`. The script captures 1440, 1024, 390 and 375 px for every page; to keep the repository small only the Daily page keeps all four widths and the other pages keep 1440 and 375. Folders: `empty/` (empty workspace), `synthetic/` (populated, long German compound titles, Korean text, a stale briefing, an overdue application), `states/` (workspace unreachable).

## 1. Method and coverage
- Pages: all 11 (오늘의 브리핑, 경력 노트, 인터뷰, 강점과 진로, 공고 연구, 지원 관리, 서류 작성, 성장 탐색, 커리어 지도, 커리어 브리핑, 내 데이터), populated and empty; the unreachable-workspace error state.
- Reviewed by eye in detail: Daily (empty and populated), 공고 연구 and 서류 작성. The remaining pages were captured and checked for overflow only; their findings are D2 audit items, not conclusions here.
- Automated: no horizontal overflow at 375/390/1024 on every page (`tests/journey/y-design-shell.spec.ts`), contrast audit of every visible text element (`tests/journey/contrast.spec.ts`), 44 px controls, keyboard order.
- Not measured: screen-reader output, Windows high-contrast, 200% zoom/400% reflow, real-device touch, Korean/Latin font rendering on other operating systems.

## 2. Prioritized findings (current state, "before")
| # | Priority | Finding | Evidence |
|---|---|---|---|
| 1 | High | Eleven equal-weight tabs with no relation to the owner's journey. At 375 px they wrap into four ragged rows; nothing says where to begin. | `before/empty/daily-375.png`, `before/synthetic/daily-1440.png` |
| 2 | High | The first screen has no single next action. With an empty workspace the only filled button is 브리핑 만들기, although there is nothing to brief; the instruction to start with 경력 노트 is a sentence inside a status line. | `before/empty/daily-375.png` |
| 3 | High | 서류 작성 stacks five studios (CV, letters, profiles, interview, follow-up) in one 5,600 px page at 375 px with long explanatory paragraphs before each form. | `before/synthetic/documents-375.png` |
| 4 | High | 공고 연구 is one 3,650 px column: the paste form, the search form, the shortlist and the full requirement review share one reading order; the requirement block repeats three labelled controls per requirement. | `before/synthetic/research-1440.png` |
| 5 | Medium | The wordmark is about 6 rem and pushes the real heading down on every page. | `before/empty/daily-1440.png` |
| 6 | Medium | Empty columns on Daily ("먼저 검토할 공고" with nothing to show) leave a large void beside the action list. | `before/synthetic/daily-1440.png` |
| 7 | Medium | The save status line sits above the navigation and shifts it by one line when a message appears (already recorded in DESIGN_SPEC section 7). | `before/synthetic/research-1440.png` |
| 8 | Medium | Confirmed evidence, hypothesis, missing information and vacancy readiness are separated by wording but not by a consistent visual convention across pages. | Atlas, 공고 연구, 강점과 진로 |
| 9 | Low | Privacy and save behaviour are stated only in the footer and in the data page. | all pages |
| 10 | Low | Disabled buttons keep 62% opacity (exempt from WCAG contrast, hard to read). | 공고 연구, "AI 매칭 초안 요청" |

Strengths to keep: paper/forest palette with measured contrast, Korean-first serif headings, status always in words, no card walls, the skip link, 3 px focus ring, 44 px targets, reduced-motion support.

## 3. Design direction (proposal, not approved)
- **Typography.** System fonts only (no remote or bundled fonts): Georgia with Korean serif fallbacks for headings, system sans for body. A licensed, self-hosted Latin display face and Pretendard are an open decision (see section 7); nothing is added without approval.
- **Palette.** Keep the existing tokens: paper `#F4F1E8`, ink `#252923`, forest `#344D40`, moss `#B3BD96` (decoration only, 1.75:1), clay `#BB674D` (decoration), clay text `#8A4630`, muted `#4D5749`. Measured pairs are in DESIGN_SPEC section 7.
- **Hierarchy.** Small wordmark; one H1 per page; one filled button per view; secondary actions are outlined; navigation grouped by journey stage; whitespace and thin rules instead of boxes.
- **Evidence vocabulary (to roll out in D2).** One convention everywhere: solid left rule and the word 확인한 사실 for confirmed evidence; dashed rule and 가설 for hypothesis; double rule and 아직 모름 for unknown; and "공고 대비 준비 상태" always separated from "직군 잠재력". Never color alone (already used in identity cards).
- **Forms and dialogs.** Labels above fields, 44 px minimum height, visible save status in a reserved line, explicit confirmation for destructive or profile-changing actions, focus returned to the opener after a dialog.
- **Motion.** 120–200 ms color/border transitions only, none under `prefers-reduced-motion`.

## 4. Journeys
| Stage | Owner goal | Where it lives | Next action shown on Daily |
|---|---|---|---|
| 시작 | personal history and goal | 경력 노트, 인터뷰 | "내 경험을 경력 노트에 기록하기" when there are no facts |
| 탐색 | transferable evidence, market, target | 강점과 진로, 공고 연구, 성장 탐색, 커리어 지도 | "실제 공고 원문을 붙여 넣기", then "공고의 요건 검토 이어가기" |
| 지원 | compare saved jobs, prepare, export, follow up | 지원 관리, 서류 작성, 커리어 브리핑 | "근거가 확인된 공고 검토하기", "기한이 된 지원 확인하기" |
| 관리 | privacy and data | 내 데이터 | — |

Daily-use order of the single next action (computed from the owner's own records, never a prediction or a fabricated number): no facts → no jobs → application due today or overdue → a shortlisted job with confirmed evidence → a job that needs review → build a briefing. Progressive disclosure: with an empty workspace the empty shortlist and action columns are hidden and replaced by a three-step first-use list; they appear once there is any record.

## 5. Prototype (bounded, local)
Implemented in `src/web/main.tsx`, `src/web/Daily.tsx`, `src/web/styles.css`; no schema, command, endpoint or dependency change; every page and control still exists.
1. **Shared shell.** Navigation grouped into 시작 / 탐색 / 지원 / 관리 as labelled groups (`role="group"`), same button names and order, stage names stay visible; smaller wordmark; the status line has a reserved minimum height so the navigation no longer shifts.
2. **Daily.** A "다음 한 걸음" section with one filled button and the reason in words; a "처음 시작하기" variant with a three-step list showing 기록 있음 / 아직 없음 from real counts; a privacy note; 브리핑 만들기 becomes the filled button only when it is the next step.
3. **Atlas.** Unchanged: text-first view, SVG prototype only with `?atlas-prototype=synthetic`, real-data visual layer disabled.

Before and after (synthetic):
| View | Before | After |
|---|---|---|
| Daily, empty, 375 | `before/empty/daily-375.png` | `after/empty/daily-375.png` |
| Daily, empty, 1440 | `before/empty/daily-1440.png` | `after/empty/daily-1440.png` |
| Daily, populated, 1440 | `before/synthetic/daily-1440.png` | `after/synthetic/daily-1440.png` |
| Daily, populated, 375 / 390 / 1024 | `before/synthetic/daily-{375,390,1024}.png` | `after/synthetic/daily-{375,390,1024}.png` |
| Unreachable workspace | `before/states/unreachable-{1440,375}.png` | `after/states/unreachable-{1440,375}.png` |
| Other pages (shell only changed) | `before/synthetic/<page>-{1440,375}.png` | `after/synthetic/<page>-{1440,375}.png` |

Observed after the change: at 1440 px the navigation uses two rows (시작 and 탐색, then 지원 and 관리), which is acceptable but not final; on 375 px the stages stack with their names, so the navigation is slightly taller than before (about 440 px against 330 px) while the wordmark is smaller. The page heading therefore does not start noticeably higher; the gain is the clear start of the Daily page, not vertical space. Shortening the navigation on small screens (for example a collapsible stage list) is an open D2 item.

## 6. Accessibility results (automated, local, Chromium)
- Every page opens from the grouped navigation by click and by keyboard (Tab order follows the visual order, Enter activates); `aria-current="page"` marks the current page.
- No horizontal overflow at 375, 390 and 1024 px on all eleven pages with the synthetic fixtures including long German compounds.
- The contrast audit (`contrast.spec.ts`) passes on the audited screens after the change; it checks every visible text element against 4.5:1 and 3:1 for large text. The previous measured minimum (6.2:1, DESIGN_SPEC section 7) was not re-recorded.
- Reduced motion: button transitions compute to 0 s under `prefers-reduced-motion: reduce`.
- The status line reserves at least 40 px so announcements do not move content.
Not verified: screen readers, 200% zoom, high-contrast mode, touch on a real device.

## 7. Unresolved decisions for the owner
1. Approve or change the stage names and grouping (시작 / 탐색 / 지원 / 관리).
2. Approve the system-font stack, or approve licensed self-hosted fonts (Latin display face, Pretendard) as a separate addition.
3. Whether 서류 작성 becomes one studio per tab with a picker (recommended) or stays one page with collapsible sections.
4. Whether 공고 연구 splits into 공고 입력, 후보 목록 and 요건 검토 (recommended) with a persistent "current job" header.
5. Whether the five-row desktop navigation should become a left rail on wide screens.
6. Atlas real-data visual layer: still not approved; synthetic screenshots in `docs/atlas-prototype/` await review.

## 8. Owner review checklist (visual signoff)
- [ ] First screen with an empty workspace: is the next step obvious (`after/empty/daily-*.png`)?
- [ ] Populated Daily: does one filled button carry the main action (`after/synthetic/daily-*.png`)?
- [ ] Is the stage grouping understandable on 375 px?
- [ ] Is the smaller wordmark acceptable for the brand?
- [ ] Sign off or reject each decision in section 7.
Until this is answered, the prototype is not a release candidate and D2 does not start.

## 9. D2 implementation checklist (after signoff; each item its own bounded change)
1. Tokens: spacing scale (4/8/12/16/24/32/48/64), type scale, evidence-state classes, shared button/form/dialog styles in one section of `styles.css`.
2. 공고 연구: split into input, shortlist and requirement review; sticky current-job header; keep every command.
3. 서류 작성: one studio at a time with a picker; shorter lead paragraphs, details in disclosures.
4. 경력 노트 and 인터뷰: review and apply the evidence-state vocabulary; save status and unsaved-edit warning.
5. 강점과 진로, 성장 탐색: apply evidence-state vocabulary, unify empty states (no run, no matches, missing profile, error).
6. 지원 관리: compact list, due-date emphasis in words, link to preparation and follow-up.
7. 커리어 지도: apply the shell and vocabulary; real-data visual layer only after separate approval.
8. 내 데이터: privacy summary at the top.
9. Accessibility pass: screen-reader review, 200% zoom, high-contrast mode, real-device touch.
10. Re-capture all screens, update this document, request visual signoff.

## 10. Revised sequence
D1 (this audit and prototype) → owner visual signoff → D2 roll-out (checklist above) → S8 live model and job-source validation and readiness audit (separate approval, unchanged) → S9 private release (separate approval, unchanged). Legacy real-owner (#1) and live-evaluation gates and the unapproved remote migrations 0011 to 0016 are unchanged.

## 11. Revision after the senior product design review (PR #58, 2026-12-10)
The review found the first prototype looked like printed admin documentation: uniform beige, repeated heavy rules, a ~440 px tall mobile navigation, long safety paragraphs and every studio exposed. This revision replaces the D1 visual direction (sections 3 and 5 here) with `docs/DESIGN_SPEC.md` section 8; the findings in section 2 still describe the old state.

**What changed (real app, `docs/design-revision/`):** five destinations (rail on desktop, 60 px bottom bar plus sub-menu chips on mobile; the mobile navigation went from about 440 px to a 52 px bar and a 60 px bar); neutral canvas, white surfaces, hairline lines, no heavy rules; semantic tokens; Today rebuilt (one CTA, real records, progress only from records, briefing status secondary, safety text at the shortlist); inviting first-use and unreachable-workspace states; document title follows the page. No endpoint, schema, migration, dependency or provider change.

**Route-to-destination matrix.** 오늘의 브리핑, 커리어 브리핑 → 오늘. 경력 노트, 인터뷰, 강점과 진로 → 나의 경험. 공고 연구, 커리어 지도 → 탐색. 성장 탐색 → 성장. 지원 관리, 서류 작성 → 지원. 내 데이터 → secondary. Cross-page actions (open review, open evidence, open applications/growth, Atlas "open job") keep working and open the page inside its destination.

**Evidence.** Screens: `docs/design-revision/desktop|mobile/` (viewport shots plus `today-full`). Tests: `y-design-shell.spec.ts` (7, rail by keyboard, mobile bar and sub-menu, first screen CTA at 375×812, no overflow at 375/390/640/768/1024/1440, reserved status, reduced motion, retryable error), the existing `contrast` audit (lowest rendered text ratio 6.28:1), `editorial` and all other journeys through `tests/support/nav.ts`.

**Not done, honestly:** research split view, document-studio selector, My Story guidance, the 성장 탐색 split, Atlas for real data (all D2, after signoff); the other pages inherit tokens but keep their old layouts, so long forms (공고 연구, 서류 작성) are still long on mobile. Not measured: screen-reader output, Windows high contrast, real 200 % browser zoom (a 640 px viewport was used as an equivalent), real-device touch and safe-area behaviour, dialog focus traps (this revision adds no dialogs).

## 12. PM review of 0c577a9 and the changes made (2026-12-10)

Findings: (a) five CI failures; (b) the visual direction still read as a generic admin workspace, with an empty opportunity card and repeated disclaimers filling the first mobile screen; (c) the two concepts and the Explore and Studio concepts were not findable.

(a) See the diagnosis in [TEST_REPORT.md](TEST_REPORT.md): one real regression (print headings lost the document font and a ligature split "Profil" in the PDF) and four cascade failures from a left-over fixture.

(b) Today, changed:
- The hero is one block: a display-type next step, one primary action and, beside it, the owner's path. The heavy left border is gone.
- The first-use steps and the populated path are the same element: a dot path drawn only from record counts (filled = a record exists, ringed = where to go next, hollow = later; each carries words, so colour is never the only signal). No score, no invented metric.
- Empty areas are one quiet line instead of a card. The "limits" sentence appears once, next to the candidates it qualifies, and is shorter. The "blocked or needs checking" note is dropped when the next step already points at that review.
- The briefing status is a small footer line; failures and stale briefings stay visible with the clay marker.
- Mobile: sub-menu changed from filled pills to underlined tabs (about 20 px less height); the primary action is inside the first 375×812 screen in both states.

(c) [Screenshot index](design-explorations/SCREENSHOT_INDEX.md) lists both concepts at desktop and mobile, the Explore split detail, the Application Studio preview, the Atlas concept, and the real app.

Still open: owner visual signoff; screen reader, Windows high contrast, real 200% zoom and real devices; D2 pages.

## 13. Owner rejection of 87bc8cd and decision record (2026-12-10)

**Rejected:** the shell/Today styling of 87bc8cd and the two earlier explorations (A and B). Reasons recorded by the owner: near-identical neutral/green styling, flat typography, sparse content; A reads as generic admin UI, B as a stretched document; the Atlas concept is one decorative path, not an exploratory model. No visual signoff. The CI repairs (section 12, TEST_REPORT) stand.

**Decision:** do not iterate the current shell styling and do not roll it out in D2. Design first. A standalone, local, synthetic design lab (`docs/design-lab/`, no production code, no dependencies, no network) compares three substantially different directions on one shared fictional dataset: 1 Discovery canvas (recommended hypothesis), 2 Career studio, 3 Personal atlas. The recommended direction also covers Application Studio with a German A4 preview and the guided My Story interview. Index: `docs/design-lab/SCREENSHOT_INDEX.md`; rationale, tokens and trade-offs: `docs/design-lab/index.html`.

**Gate:** the production UI is unchanged by the lab. The owner picks one direction (or a named combination); only then is it implemented in D2 in bounded slices, each with the existing tests. Not authorized by the lab: a real-data graph, a typeface download (Pretendard and Noto Serif KR are proposals only, license evidence to be attached on approval), any migration, live or paid call, deployment or merge.


## 10. D1.2 identity reset — lavender-indigo prototype (issue #59)
Owner direction (2026-12-10): abandon the forest/beige journal aesthetic; interactive, modern, soft, smooth. Result: [design lab v2](design-lab/v2/index.html) with [screenshot index](design-lab/v2/SCREENSHOT_INDEX.md). Decision record in `DECISIONS.md`; tokens in `DESIGN_SPEC.md` §10.

**Before (d136ca4) → after.** Before: beige paper, forest green focus faces, serif display, 2–3px corners, rigid rows, journal rhythm. After: cool canvas with ambient lavender light, white layered surfaces, soft radii, one gradient hero per screen, dot-to-path motif, pill filters and a drawer/sheet for context. Information architecture and fixture are identical, so the change is visual and interaction only.

**Automated checks** (`tests/e2e/design-lab-v2.spec.ts`, file:// pages, no network): WCAG AA text contrast on the three screens (gradient hero audited on its darkest text-bearing stop plus explicit stop ratios), no horizontal overflow at 375/390/768/1024/1440 in rich and empty data, keyboard selection, arrow navigation, Escape with focus restoration, filters, list alternative, explicit hypothesis confirmation flowing into Today and Studio, learning progress, A4 live update, suggestion confirmation, mobile tab edit preservation, no C1 claim in the CV, reduced-motion and 180–240ms timing.
**Not verified:** screen readers, real touch devices, 200% browser zoom, video of motion (no encoder here; four time-stamped frames are provided), long German compound words beyond the fixture. Owner visual signoff is pending.


## 11. D2.0 Phase A — Quiet Intelligence refinement (issue #60, PR #58, owner signoff pending)

Owner feedback: keep the fluid v2 direction, avoid strong lavender. Findings from the v2 renders: oversized saturated purple gradient hero (#4A3BD0/#5B4AE6/#6470F0), purple ambient page wash, several competing purple controls, a mobile hero that filled most of the first viewport.

**Changes (lab only, `docs/design-lab/v2`).** Canvas #F8F9FC, white surfaces, graphite ink #202431, slate #626B7C, pale mist #F0EFF8, dusty indigo #635C9E used only for the primary action, selection, progress and focus (#7A74B5 outline). Ambient gradient, gradient hero, white-on-purple text, coloured shadows and the gradient logo are removed. Hero is a solid mist panel with dark text, one insight and one primary action. Hypothesis is now slate blue (#5B7FB8, dashed) so it is not confused with the indigo accent; confirmed/gap/stale/unknown keep their colours, glyphs and dash patterns, so no state is colour-only. Atlas edges are thinner (1.8px, 3px for the selected path) and the node chrome is neutral. Studio preview frame is neutral grey with graphite A4 accents. Today mobile: heading first, next action directly after it, evidence quote and the "counts are not a score" safety note below; the secondary action copy is hidden on mobile only (it stays on desktop).

**Measured.** Contrast (computed): white on #635C9E 5.91:1; #4F4888 on mist 7.04:1; slate on canvas 5.10:1, on mist 4.70:1; graphite on mist 13.55:1; state marks on white 4.06:1 to 4.21:1 or more (3:1 needed). Mobile 390×844 hero height 436px (52% of the viewport) with the primary action above the tab bar; the previous hero consumed almost the whole first viewport per issue #60. `tests/e2e/design-lab-v2.spec.ts`: 30 passed (adds a token contrast/no-gradient test and a mobile first-viewport test; the old gradient-stop test is replaced).

**Not verified.** Screen reader, real devices, 200% zoom, GitHub Actions on the new head, Windows. Before/after screenshots: `design-lab/v2/SCREENSHOT_INDEX.md`. Phase B (production tokens and shell) is not started and requires explicit owner approval of these specific screens.

## 12. D2.0 Phase B — production foundation (issue #60, PR #58; owner instruction "2단계 시행", 2026-12-10)

Scope kept bounded: semantic tokens in `src/web/styles.css` moved to Quiet Intelligence (canvas #F8F9FC, ink #202431, muted #626B7C, mist #F0EFF8, accent #635C9E, focus #635C9E, hypothesis #3A5A8C, confirmed #0B6B4A); legacy `--forest*`/`--moss` names are aliases of the accent so no component was rewritten; display type is now the sans stack (no serif); radius 10px; the Today next-step panel is a mist panel with dark text. Structure is unchanged: all 11 pages in five destinations, rail/top bar/bottom bar, sub-tabs, save/error/stale status lines, privacy notes, print/ATS output, data contracts and no new dependency, asset, migration, route or data. No real-data Atlas graph, no other page redesigned (D2 later slices).

Verified locally (Linux, pre-installed Chromium, temporary uncommitted configs): typecheck and eslint clean, build ok, foundation e2e 37 passed (includes the lab), journey e2e 48 passed after one expectation update (`contrast.spec.ts` asserted the old forest accent `rgb(36, 74, 60)`; it now asserts the new token `rgb(99, 92, 158)`; every contrast and overflow assertion is unchanged). Lowest rendered text ratio on the audited screens: 5.10:1. Screenshots of the real app (synthetic fixtures): `docs/design-audit/phase-b/` (compare with `docs/design-audit/after/`, the D1 version).

Not verified: GitHub Actions on the new head (Windows/Ubuntu), screen reader, real devices, browser zoom beyond the 640px equivalent already tested. Other pages inherit the tokens but keep their old layouts; they still need the D2 slices.

## 13. D2.1 — Explore workspace and Career Atlas (issue #61, PR #58)

Actual app, not the lab. Screenshots (synthetic fixtures, isolated temporary database): `docs/design-audit/d2-1-explore/` (`explore-split-desktop`, `explore-evidence-*`, `explore-unsaved-*`, `explore-detail|list|add-mobile`, `explore-empty-*`, `atlas-path-*`, `atlas-empty-*`; `atlas-synthetic-prototype-desktop` is the labelled synthetic-only visual prototype). The lab renders in `docs/design-lab/v2/screens/` stay mock-only.

**공고 연구 (Explore).** Three panes in one workspace: 저장한 공고 (compact list with disposition and assessment text, plus the existing ranked candidate list in a disclosure), 공고 찾기·추가 (manual import and provider search, unchanged), 선택한 공고 (detail). Below 960 px one pane shows at a time with a pane switcher and a back button; from 960 px the list/add column sits beside the detail. Pane switching is CSS-driven, all panes stay mounted, so the add form and search results keep their text. A vacancy just recorded becomes the selected one; the selection survives leaving and re-entering the page. Unsaved review edits (judgement, requirement kind, evidence, conditions, notes) are detected against the stored review; switching vacancies then shows an inline confirmation ("변경을 버리고 이동" / "계속 편집"), never a silent drop. Requirements are grouped by their kind with the state word, the number of linked owner evidence items and the exact quote; the AI draft reason is labelled as a hypothesis until the owner decides. One contextual next action comes from the existing `nextAction`; counts are what the owner marked, never a score. Cross links open 지원 관리, 성장 탐색 and 커리어 지도 only (no new deep links, so no record id is passed to Atlas, which has its own selection).

**커리어 지도 (Atlas, text-first).** Same atlas-v1 model and filters. Secondary filters sit in one disclosure; search, the hypothesis switch and a "필터 초기화" button stay visible. Selecting an item opens a sticky, nonmodal detail panel on wide screens and a panel under the list on small screens, scrolled into view with motion only when allowed. Focus moves to the panel; Escape or "← 목록으로" returns to the exact row. Connections render as path rows whose border and word give the state (confirmed, hypothesis dashed, stored relation), with a text legend. The graph visual stays off for real data (`ATLAS_VISUAL_REAL_DATA=false`); the synthetic flag still gates the prototype.

**Verified locally (Linux, pre-installed Chromium, temporary uncommitted Playwright configs).** See `docs/TEST_REPORT.md` for the commands and counts. Not verified: GitHub Actions on the new head, screen reader, real devices, browser zoom beyond the existing 640 px equivalent, owner visual approval.

**Gated / not done.** Real-data Atlas graph (needs separate authorization); AI matching and provider search behaviour unchanged and not exercised live; no deep link from the Explore detail to a specific Atlas node; D2.2 Application Studio next.

## 14. D2.2 — Application Studio (issue #62, PR #58)

Actual app, not the lab. Screenshots (synthetic fixtures, isolated temporary database): `docs/design-audit/d2-2-studio/` (`studio-empty|ready-*`, `cv-edit-*`, `cv-preview-unsaved-*`, `cv-unsaved-confirm-*`, `cv-context-*`, `letter-preview-*`, `studio-materials|profile|interview|communication-*`, each desktop 1440x900 and mobile 390x844). The lab renders in `docs/design-lab/v2/screens/` remain mock-only.

**One studio at a time.** 서류 작성 now has a picker (CV·자기소개서, 지원 자료, 프로필·포트폴리오, 면접 연습, 후속·감사 메일) instead of five stacked forms. All studios stay mounted and only the inactive ones are hidden, so typed text, open drafts and half-filled forms survive switching; switching saves nothing. Every studio keeps its own save, review, copy, download and print rules, its own server revision fence and its own saved version history (application-specific drafts stay distinct). The master record is a disclosure inside the CV studio (open while empty) instead of a mandatory block before every task.

**Editor, live A4 preview, context (CV and letter).** From 1100 px the editor sits beside a live A4 sheet; below that, three views (편집, A4 미리보기, 근거와 한계) show one at a time over the same draft state. The sheet renders the same `CleanDoc` component the printable document uses (one rendering truth), scaled with a CSS transform, "화면에 맞추기" or 100% inside its own scroll frame, growing past one page instead of clipping; the real page break is decided at print time. The preview sits inside `.no-print` and uses its own class, so it never reaches the printed page and the `.print-doc` selectors, Arial/no-ligature rules and the pdf.js reading-order assertions are untouched. The preview text is also available as editable text on the left. A status chip says 저장하지 않은 새 초안, 저장하지 않은 변경, 저장됨 · 초안, 저장됨 · 검토 완료 or 현재 기록과 맞지 않음. Changing type, language or target, rebuilding, or opening an older version with unsaved edits asks first ("변경을 버리고 계속" / "계속 편집"); a stale draft is never re-pinned silently. The context view keeps the existing readiness checks and the exact stored job requirements that the document does not claim to meet, with 아직 모름 and 차이 as separate words.

**Not changed.** No new schema, endpoint, AI feature or live request; no new dependency or font; Materials, Profiles, Interview and Communication keep their own layouts and previews (they are not forced into an A4 frame). Checkboxes and radios across the app now keep their natural size (they had inherited the full-width text-field rule).

**Verified locally** (see `docs/TEST_REPORT.md`). Not verified: GitHub Actions on the new head, screen reader, real devices, browser zoom beyond the existing 640 px equivalent, owner visual approval. Known limit: on a 390 px screen the fitted A4 sheet is about 42% scale; 100% scrolls inside the frame.
