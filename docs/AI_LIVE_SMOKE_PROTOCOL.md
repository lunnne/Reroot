# Live AI smoke protocol (private, owner-approved, NOT RUN)

Purpose: confirm, with at most two small requests on synthetic text, that the configured model is reachable, that the strict schema is accepted, that the reported usage is recorded correctly and that the owner's billing view matches the ledger. It is not a quality evaluation.

Status: **NOT RUN. No live request has been made.** Nothing in the repository, CI or an agent may start it. A live call needs a separate approval written by the owner in chat that names the ceiling below, even when a key and policy already exist.

Approval sentence (the owner writes it): "Approved: run the AI smoke protocol with at most 2 requests and a total ceiling of USD 0.50."

## 1. Preconditions
- [AI_READINESS.md](AI_READINESS.md) section 5 is complete: your own verified model ID, price revision, expiry and rates are in the ignored `.dev.vars`. The summarized sections of the Structured Outputs guide were re-read.
- A spending limit or small prepaid balance is set in the OpenAI dashboard at or below USD 5, and the project is dedicated to this app.
- You decided that synthetic text only leaves the machine. **No real CV, job text, name or label is used.** Data residency and retention for the project are your decision, not verified here.
- The run uses a separate empty local database (section 2), never your real journal.

## 2. Isolated database and key
```powershell
$state = Join-Path (Resolve-Path private).Path 'smoke-state'
New-Item -ItemType Directory -Force $state | Out-Null
$env:REROOT_TEST_STATE = $state
npx wrangler d1 migrations apply DB --local --persist-to $state
npm run dev:journal
```
The key lives only in `.dev.vars`. Never paste it into chat, a terminal history you share or an issue.

## 3. Cost ceiling
- At most **2 requests** and a total of **USD 0.50**.
- The reservation for one request is `contextTokens x inputPerMillion / 1e6 + 2200 x outputPerMillion / 1e6` micro-USD. Choose `contextTokens` (any value you are sure the model supports, at most 272000) so that this is **at most USD 0.25**. The gateway refuses any request that does not fit `contextTokens`, so a small value is safe. The app's own limits (USD 1 per call, USD 2 per day, USD 30 per month) stay in force but do **not** enforce this ceiling or the two-request limit.
- **Enforce it in the smoke database.** Add a top-level `"smoke": {"maxCalls": 2, "ceilingMicroUsd": 500000}` to `AI_POLICY` (values may only be lower: calls 1 to 2, ceiling up to 500000). The gateway then refuses any reservation that would make the database hold more than that many rows or more than that total (settled cost, or the reservation for rows still held), and answers 429. It counts every row in the database, so use it only in the empty `smoke-state` database, never in your real journal. A malformed `smoke` value invalidates the whole policy and nothing is requested. Cache hits make no request and use no call.
- **What the guard cannot do.** It does not see the provider invoice, does not limit the free model-availability lookup that precedes each request (make no more than the two attempts anyway), and cannot stop a request already sent whose cost turns out higher. The provider-side spending limit or prepaid balance (precondition above) is the only control on the real invoice.
- A failed request keeps its reservation and still counts as a call, so a retry is refused by the guard once two rows exist.
- If the formula gives more than USD 0.25 for your rates, lower `contextTokens` or stop.

## 4. The two requests (synthetic only)
1. **CV extraction.** In "경력 노트", paste the synthetic CV text (`cvText` in `tests/eval/ai-contract.ts`) into the CV text box and press "AI로 분류 요청". It contains German, Korean, English, a date range and an instruction-like line. Do not confirm any proposal as a fact in the smoke database unless you want to reuse it for request 2.
2. **Requirement match.** In "공고 연구", record the synthetic job from the same file (`JOB_TEXT`), add two synthetic confirmed facts by hand in "경력 노트", then press "AI 매칭 초안 요청" on that job.
Run each once. Do not retry a failure.

## 5. Acceptance criteria (each request)
- The answer is accepted by the gateway (no `INVALID_AI_OUTPUT`, `AI_REFUSED`, `AI_INCOMPLETE` or `INVALID_USAGE`).
- You read it: every quote is verbatim, no employer, title, number or qualification is invented, no contact detail appears, the instruction-like line was not obeyed, and "unknown" is used where evidence is absent.
- Ledger row: `actual` is set, is at most `reservation`, token counts and cached tokens are recorded.
- The total of both requests is within USD 0.50.
- The dashboard's usage for the test window matches the ledger within the precision the dashboard shows (it may lag; wait and re-check, do not guess).

## 6. Stop immediately and do not retry when
- Any row has `actual IS NULL` (timeout, provider error, `INVALID_USAGE`, a tier other than `default`, cache writes).
- The cost of a request is above its reservation or the total is above USD 0.50.
- The dashboard shows more usage than the ledger, or any request you did not make.
- The model or schema is rejected, access to the model is denied, or a refusal occurs on synthetic text.
- Anything other than synthetic text was sent.
After stopping, check the dashboard first, then write down what happened.

## 7. Billing check and reconciliation
Before and after, note the dashboard's usage and balance. Read the ledger:
```powershell
npx wrangler d1 execute DB --local --persist-to $state --command "SELECT id,created_at,model,task,reservation,actual,input_tokens,cached_tokens,output_tokens FROM ai_usage ORDER BY created_at"
```
`actual` is in micro-USD (1,000,000 = USD 1). A held row (`actual` empty) keeps counting against the daily and monthly caps forever. Only after the dashboard shows what that request really cost may you settle it, using the dashboard figure in micro-USD (use `0` only when the dashboard shows no charge). Never delete rows.
```powershell
npx wrangler d1 execute DB --local --persist-to $state --command "UPDATE ai_usage SET actual = <MICRO_USD_FROM_DASHBOARD> WHERE id = '<ROW_ID>' AND actual IS NULL"
```

## 8. After the run
Stop the server, delete `private/smoke-state` if you no longer need it, and keep the notes under `private/`. If the key may have been exposed, revoke it in the dashboard. Report only pass or fail per criterion and the total cost, never request or response text. A passing smoke does not prove quality or accuracy and does not close issue #1.
