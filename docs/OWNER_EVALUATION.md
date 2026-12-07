# Owner evaluation protocol (preliminary baseline)

Purpose: measure, on 5–10 real job descriptions and owner-confirmed evidence, whether the deterministic assessment and shortlist behave usefully. This is a small preliminary baseline. It does not replace the 30–50 listing golden set in [EVALUATION.md](EVALUATION.md), and its results must not be extrapolated to all of Germany.

Status: **NOT RUN**. No real job or personal evidence has been used. The synthetic cases in `tests/eval/synthetic-cases.ts` only verify the rules.

## Privacy rules
- Keep real inputs and results only under `private/evaluation/` (ignored by Git) or outside the repository. Never commit, paste into chat, or send real job text, CV text or labels to a provider.
- Use only listings you may keep a private snapshot of. Record the source and date, not provider archives. Do not bulk-copy search results.
- Delete the folder when finished unless you decide to keep it locally.

## Procedure
1. Pick 5–10 real German or English listings you would plausibly consider. Include at least one you expect to be a poor fit and one with a requirement you cannot meet.
2. In the journal, confirm the profile evidence (facts) first. Do not add evidence only to make a listing pass.
3. Record each listing as a manual snapshot, split its lines into mandatory, preferred and responsibility, link only evidence that truly supports each requirement, and review your must-have conditions.
4. Before looking at the shortlist, write your own label per listing in `private/evaluation/labels.md` using `docs/templates/owner-evaluation-template.md`.
5. Compare your labels with the application's status and shortlist. Fill in the result table and the error lists.
6. Re-run after changing evidence to confirm that stale reviews are flagged.

## What to record per listing
| Field | Meaning |
|---|---|
| id, source, date checked | Your own reference, where it came from, and when you read it. |
| relevance 0/1/2 | 0 irrelevant, 1 possible, 2 useful, as you judge it. |
| mandatory / preferred | Each requirement line and its class, as you read it. |
| your expected status | blocked, needs check, or worth reviewing after verifying the source. |
| application status | What the journal showed. |
| match | Same, too optimistic, or too cautious. |
| false positive | Shown as worth reviewing but you would not apply. State why. |
| missed transferable skill | Evidence you hold that supports a requirement but was not linked or suggested. |
| unknowns | Requirements or conditions you could not decide from the text. |
| next action useful? | Yes, no, or unclear, and the action you would take instead. |

## Report
Write sample size, how listings were chosen, counts of matches and each error type, and limitations (small and hand-picked sample, single reviewer, your own evidence labels, no hiring outcomes). Report precision only as "x of y shortlisted listings were useful" with both numbers, and state when fewer than five were shown. Never report a probability of being hired.

## What a failure means
A false positive caused by a missing mandatory requirement, a linked evidence mistake or an unflagged stale review blocks wider use of the shortlist until fixed. A missed transferable skill is a candidate for a better suggestion list, which is a separate task.
