# REROOT — Product specification
v0.1 · 2026-12-04 · owner approval pending for proposed defaults

## 1. Product intent
REROOT is a Career Navigation Agent for immigrants rebuilding their career in a new labor market. The first market is Germany, the first real user is the owner, and the longer-term ambition is a multi-user service. It connects personal evidence and selling points to real market needs and identifies which learning efforts can expand that intersection. It should make job search an engaging experience of discovery rather than repetitive administrative work.

The observed problem is repetitive searching; perceived lack of experience, language barriers, difficulty articulating strengths and declining confidence are product hypotheses to validate, not universal facts about immigrants. No promise of employment or psychological benefit. Do not treat nationality or age as suitability signals.

## 2. Scope and priorities
P0 = required for first dependable personal release. P1 = after P0 is usable, within or beyond 14 days. P2 = future beta/commercial. The calendar is a target, not a feature deadline.

| ID | Priority | Capability | Acceptance |
|---|---|---|---|
| F01 | P0 | Private workspace | authenticated owner only; test account isolation |
| F02 | P0 | Identity onboarding | editable experiences, skills, evidence and constraints; import pasted CV and guided interview |
| F03 | P0 | Analyze job text | real pasted job + link optional; matched evidence and requirements; persist result |
| F04 | P0 | Discover real jobs | at least one approved automated source plus manual capture; German/English search |
| F05 | P0 | Match and verify | deterministic constraints, evidence-based ranking, status and source links |
| F06 | P0 | Daily briefing | up to 3–5 useful new jobs; fewer or zero allowed; failures disclosed |
| F07 | P0 | Growth navigation | prioritized actionable skill/language gaps backed by distinct relevant jobs |
| F08 | P0 | Feedback and memory | saved/rejected/applied plus reason; editable preferences; future ranking reflects confirmed changes |
| F09 | P0 | Application workspace | save jobs, track application state; draft selling points and cover letter on demand from verified evidence |
| F10 | P0 | Cost & reliability | pre-call budget reservations, retry boundaries, run logs, partial failures, recovery |
| F11 | P0 | Scheduled discovery | private, at most one scheduled run per Berlin local day; manual run with limits; persisted results |
| F12 | P1 | Career Atlas | interactive evidence → skill → role relationships with accessible text fallback |
| F13 | P1 | CV export, company research | grounded export/drafts; no automatic submission |
| F14 | P1 | Optional PDF import | local/client parsing after compatibility test, text preview before ingestion |
| F15 | P2 | Beta/commercial | invite onboarding, billing, provider licenses, full privacy compliance review, abuse controls |

## 3. User journeys
### A. Discover my value
Enter a CV as text or fill structured fields. Interview asks 1–3 focused questions at a time about work, accomplishments, tools, language use, likes and dislikes. The model suggests transferable skills with source evidence. User edits and confirms; unconfirmed claims are labeled and excluded from factual application text. Never require sensitive attributes unrelated to work. A profile can be incomplete.
### B. Find my next job today
User sets actual must-have and preferred constraints (location, commute, hours, remote, language, employment type, compensation if known). Initial geography Berlin/Germany, Korean UI; exact values are user choices, not hardcoded facts. Search generates bilingual role terms from approved profile data. Collect listings, normalize, deduplicate, verify source/status, filter and rank. Show three groups: Ready now, Stretch, Future potential; separate unresolved mandatory conditions. Show direct link where obtained, provider source, checked timestamp, language requirements, why match, why not, and confidence in evidence. User can save/dismiss or revise filters. No forced recommendations.
### C. Connect the dots and grow
For each candidate, show actual experience → transferable skill → quoted job requirement. Where a gap exists, distinguish mandatory vs preferred vs unclear. Aggregate across relevant distinct listings, show denominator and date range, prioritize actionable learning based on demand, user interest, urgency and effort. Offer specific tasks (e.g. practice German interview responses for an identified role). Never advise delaying all applications until every skill is learned.
### D. Apply with agency
User opens original listing, confirms eligibility and decides to apply. Generate editable Korean strategy plus German/English draft matching the job language. Use only confirmed facts and highlight placeholders. Track saved → preparing → applied → interview → offer/rejected/withdrawn; status only changes by user action. No emails or applications automatically sent.
### E. Make tomorrow better
Feedback is explicit; repeated dislikes generate a suggested preference change, not automatic deletion of career options. Daily briefing archive, growth task completion and application record survive reload. A weekly review can be manually generated in P1.

## 4. UX and success metrics
Daily is the landing page, not a chat wall. Every day offers useful new opportunities, reasoned next steps and optional learning. Show last successful run and partial failures. Design details in DESIGN_SPEC. Measure time to useful shortlist vs manual baseline, Precision@5, source correctness, evidence coverage, application usefulness, cost per useful opportunity and voluntary reuse. See EVALUATION for proposed numeric targets. Actual performance is unknown until tests.

## 5. Boundaries
No autonomous application/email, scraping behind login, legal determination of work authorization, inference of protected attributes, open signup, billing, or broad market claims from a small sample. Work permit information is optional and user-confirmed; ambiguous requirements are marked for official verification. Personal use first; beta only after explicit release review. No personal background hardcoded in application code.
