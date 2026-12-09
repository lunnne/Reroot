# REROOT — Product specification
v0.2 · 2026-12-09 · realigned with the owner-approved direction (issue #28); capability status lives in [IMPLEMENTATION_AUDIT.md](IMPLEMENTATION_AUDIT.md)

## 1. Product intent
REROOT is an evidence-grounded **Career Navigator** for people rebuilding a career in a new labor market. The first market is Germany, the first real user is the owner, and the longer-term ambition is a multi-user service. It is not primarily a job board, an automated job search or a template generator.

Core promise: **Discover your value. Find your match. Grow with purpose.** REROOT discovers personal value the owner may not name, connects those personal dots to real market dots, and turns each connection into an action across the whole transition: understand yourself, understand the market, decide, grow, apply, learn from the outcome.

The observed problem is repetitive searching; perceived lack of experience, language barriers, difficulty articulating strengths and declining confidence are product hypotheses to validate, not universal facts. No promise of employment or psychological benefit. Do not treat nationality, age or any protected attribute as a suitability signal.

Existing infrastructure (private workspace, journal, review, tracker, drafts, growth tasks, briefings, budget guard, backup, export) is reusable. **Infrastructure completeness is not user value.** Test and milestone counts never stand in for the capabilities below; each capability is accepted only by its own criteria and by the evaluation in [EVALUATION.md](EVALUATION.md).

## 2. Capabilities
| ID | Capability | What it means |
|---|---|---|
| C1 | Deep Identity Intelligence | An adaptive, evidence-seeking interview about responsibilities, situations, actions, outcomes, constraints and interests. It surfaces implicit transferable skills, cross-domain strengths, differentiators and selling points even when job titles or literal keywords differ. Every item is one of: **observed fact**, **plausible interpretation**, **aspiration**, **unknown**. The owner sees the original evidence and confirms or corrects. The system asks a follow-up instead of inventing experience, metrics, seniority or credentials, and never infers or uses sensitive traits. |
| C2 | Market Intelligence | Analysis of actual, permitted job descriptions across relevant role families: exact original quotes, source, collection date, verification status, kind (mandatory, preferred, responsibility, unknown), role and skill normalization the owner can correct, distinct-job denominators, sample coverage and limitations. Includes deliberate exploration of adjacent roles and of German and English terminology beyond the owner's current title, and separates role-level patterns from individual vacancies. No assumed real-time freshness, no unlicensed automated querying or bulk retention, and a small sample never implies broad market demand. |
| C3 | Connecting the Dots | Explicit chains: **evidence → transferable skill → market requirement → role → differentiated selling point**. Semantic proposals are grounded in quotes and confirmed facts and state why the connection works, how strong it is, its limits, contradictions and the next verification. An unknown mandatory condition never silently becomes met. Non-obvious roles can be explored without pretending qualifications. No arbitrary match percentages and no fabricated market results. |
| C4 | Bidirectional Navigation | **Forward:** current evidence → plausible role families → actual opportunities → *apply now*, *stretch / verify* or *not yet*. **Backward:** owner-selected target role → actual market requirements → confirmed skill gaps → prioritized development plan. Both run at the same time; applying never waits for study to finish. Role potential is shown separately from vacancy readiness, with explicit blockers, uncertainty and next actions. The owner chooses targets and constraints; nothing is forced. |
| C5 | Growth Intelligence | A personalized development roadmap for a target role, prioritized by evidenced need, mandatory versus preferred, existing strengths, urgency, owner interest, effort and feasibility. Concrete weekly tasks, practice, project and portfolio evidence, appropriate resources, and courses or certifications only when relevant and verifiable. It distinguishes knowledge from demonstrated capability; completing a task never establishes competence by itself. The plan updates as evidence and preferences change and supports an apply-while-learning strategy. No guarantees, no invented courses. |
| C6 | Application Studio A–Z | One owner-confirmed **master career record** reused to build role- and company-specific, editable German or English: a full structured CV (Lebenslauf), cover letter (Anschreiben), motivation letter, application email, relevant LinkedIn or Xing profile text, portfolio guidance, interview questions with evidence-grounded STAR answer preparation, follow-up and thank-you drafts, and application tracking. CV and cover letter come first. See section 4. |
| C7 | Career Atlas | An accessible exploration of real evidence, skills, roles, gaps and next actions. An optional visual layer that follows once the underlying intelligence is useful; never an ornamental graph. |
| C8 | Ongoing Career Agent | Briefings, schedule, feedback and learning updates that feed C1–C6. External automatic discovery stays permission-gated and the production scheduler stays inactive until separately authorized. |

## 3. Features and priorities
P0 = required for the first dependable personal release. P1 = after P0 is usable. P2 = future beta or commercial. The calendar is a target, not a deadline. IDs F01–F15 are unchanged; F16 onward are new. "Acceptance" here is the product-level promise; slice-level criteria are in [ROADMAP.md](ROADMAP.md) and measures in [EVALUATION.md](EVALUATION.md).

| ID | Pri | Cap. | Feature | Acceptance (summary) |
|---|---|---|---|---|
| F01 | P0 | — | Private workspace | authenticated owner only; account isolation |
| F02 | P0 | C1 | Identity onboarding | editable experiences, skills, evidence and constraints; pasted CV and guided interview; extended by F16 |
| F03 | P0 | C2 | Analyze job text | real pasted job, optional link; quoted requirements; persisted result |
| F04 | P0 | C2 | Discover real jobs | at least one approved automated source plus manual capture; German and English terms; extended by F17 |
| F05 | P0 | C3, C4 | Match and verify | deterministic constraints, evidence-based status, source links; extended by F18 and F19 |
| F06 | P0 | C8 | Daily briefing | up to 3–5 useful jobs, fewer or zero allowed; failures disclosed |
| F07 | P0 | C5 | Growth navigation | evidence-backed gaps from distinct jobs; extended by F21 |
| F08 | P0 | C8 | Feedback and memory | saved, rejected, applied with reason; editable preferences; future ranking reflects confirmed changes |
| F09 | P0 | C6 | Application workspace | save jobs, track state, edit drafts from verified evidence; extended by F22–F25 |
| F10 | P0 | — | Cost and reliability | pre-call reservations, retry boundaries, logs, recovery |
| F11 | P0 | C8 | Scheduled discovery | at most one run per Berlin day; manual run with limits; permission-gated |
| F12 | P1 | C7 | Career Atlas | evidence → skill → role relationships with an accessible text equivalent |
| F13 | P1 | C6 | Company research and non-CV export | grounded; no automatic submission |
| F14 | P1 | C1 | Optional PDF import | local parsing, text preview before ingestion |
| F15 | P2 | — | Beta and commercial | invite onboarding, billing, provider licences, privacy compliance review |
| F16 | P0 | C1 | Deep identity intelligence | adaptive probes; four-way evidence status; implicit-skill proposals grounded in quotes; owner confirmation |
| F17 | P0 | C2 | Role-family and requirement intelligence | normalized, correctable role and skill keys; per-family samples with denominators; bilingual and adjacent term plan confirmed by the owner |
| F18 | P0 | C3 | Evidence-to-market connections | typed, versioned connection records with rationale, strength, limit and next verification; stale when inputs change |
| F19 | P0 | C4 | Forward navigation | role families and vacancies grouped as apply now, stretch or verify, not yet, with blockers |
| F20 | P0 | C4 | Backward navigation | owner-selected target role → requirements → confirmed gaps → plan |
| F21 | P0 | C5 | Growth roadmap | prioritized weekly plan with evidence of need, effort, feasibility and demonstrated-capability tasks |
| F22 | P0 | C6 | Master career record | structured, owner-confirmed entries (roles, employers, dates, education, languages, certifications, projects) with provenance |
| F23 | P0 | C6 | Tailored CV | full structured CV per application and language; versioned; explained changes; ATS-friendly; selectable-text PDF |
| F24 | P0 | C6 | Cover letter | full Anschreiben or letter per application and language; evidence-grounded; versioned |
| F25 | P1 | C6 | Other application materials | motivation letter, email, LinkedIn or Xing text, portfolio guidance, interview and STAR preparation, follow-up drafts |
| F26 | P1 | C8 | Learning from outcomes | feedback and completed learning update plans and proposals; confirmed preference changes only |

## 4. Application Studio A–Z (C6)
**Master career record (F22).** One owner-confirmed record is the only source for factual claims in any artifact: roles with exact titles and employers, dates (month and year, or marked unknown), education, languages with self-reported levels, certifications, projects, and the confirmed achievements and facts that link to them. Entries keep provenance (source text, interview answer, owner edit). Anything missing is a visible placeholder, never a guess.

**Tailored CV (F23).** A complete document, not bullet placeholders: header placeholders for owner-supplied contact data, professional summary, experience in the owner's own titles and dates, truthful achievement bullets rewritten from evidence in the target language without inflating scope or level, skills, education, languages with levels as stated, certifications and projects. Evidence is selected and ordered by relevance to the target requirements. Each changed phrase or section can show why it fits (the requirement quote and the linked evidence). Layout is single-column and ATS-friendly. The owner edits in a live preview. Each application keeps its own versions; earlier versions can be reopened. Print and PDF export produces selectable text, and the clean export carries no provenance markup, while the studio keeps the provenance beside it. Never fabricate metrics, credentials, titles, dates or translations that raise the claim.

**Cover letter (F24).** A full letter in German or English for one application, built from selected evidence and the target requirements, with the owner's motivation left as a clearly marked placeholder until the owner writes or confirms it. Editable, versioned, with the same provenance rules.

**Other materials (F25).** Motivation letter, application email, relevant LinkedIn or Xing profile text, portfolio guidance, likely interview questions with STAR answers drawn only from confirmed evidence (gaps are marked as gaps), and follow-up and thank-you drafts. Tracking stays with F09.

**Rules for every artifact.** Owner review before use. No automatic send, submit or post. Contact details come only from the owner. The language of the output follows the job language unless the owner chooses otherwise. Private records and credentials never leave the Worker except in a model request the owner approved under the budget guard.

## 5. User journeys
### A. Discover my value (C1)
The owner enters a CV as text or fills structured fields, then answers short, specific probes: what happened, what they did, what resulted, what they were unsure of. The system proposes transferable skills and differentiators, each tied to the owner's own words and labelled observed, interpretation, aspiration or unknown. The owner edits and confirms. Unconfirmed items are labelled and excluded from factual application text. Nothing sensitive is required. A profile can stay incomplete.
### B. Connect the dots (C2, C3)
For a role family or a vacancy the owner sees the chain from evidence through skill and quoted requirement to role and selling point, with why it works, how strong it is, what is missing and what to verify next. Unknown mandatory items stay unknown.
### C. Navigate in both directions (C4)
Forward: from confirmed evidence to plausible role families and real, permitted listings, grouped *apply now*, *stretch or verify*, *not yet*, each with blockers. Backward: the owner picks a target role; REROOT shows the requirements observed in the sample, the confirmed gaps and a prioritized plan. Both views stay open together, so the owner can apply to reachable roles while preparing for a stretch role.
### D. Grow with purpose (C5)
The plan lists a few tasks per week tied to evidenced need, with effort, a reason, and what would count as demonstrated capability (a project, a practice recording, a portfolio piece). Completing a task is a record; competence is added only as confirmed evidence.
### E. Apply with agency (C6)
The owner opens the original listing, confirms eligibility and decides. The studio produces an editable CV and letter for that job from the master record, explains the choices, tracks versions and exports a clean PDF. Status changes only by the owner. Nothing is sent automatically.
### F. Make tomorrow better (C8)
Explicit feedback, completed tasks, interview outcomes and new evidence produce proposals the owner confirms. Briefings and the archive summarize what changed; failures are shown.

## 6. UX and success metrics
The Daily page stays the landing page, not a chat wall. Design details are in [DESIGN_SPEC.md](DESIGN_SPEC.md). The measures, their targets and the difference between deterministic tests and human or live evaluation are in [EVALUATION.md](EVALUATION.md). Actual performance is unknown until measured.

## 7. Boundaries
No autonomous application or email, scraping behind login, legal determination of work authorization, inference of protected attributes, open signup, billing, or broad market claims from a small sample. Work permit information is optional and owner-confirmed; ambiguous requirements are flagged for official verification. Personal use first; beta only after explicit release review. No personal background hardcoded in application code, fixtures or documents; evaluation examples are fictional and generic. Owner real data stays private and out of Git.

## 8. Gates that this realignment keeps
Issue #1 (first real-job match with live AI and billing) stays open. These are unchanged and unmet: real-owner evaluation, paid AI quality and billing, hosted Access and private staging, provider permissions for any scheduled or bulk discovery, backups of hosted data, and owner visual approval. The USD 20 target and USD 30 hard cap, owner approval of every live call and every external effect, and source-uncertainty labelling continue to apply to all new capabilities.
