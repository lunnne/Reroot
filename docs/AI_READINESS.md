# AI gateway readiness (Milestone 5A.1)

Status: **NOT ACTIVATED.** No key is configured, no model was listed or called, no price was assumed and no money was spent. This page records what the gateway was checked against, how the owner configures it later, and what is still unverified. Issue #1 stays open.

Dated 2026-12-09. The pages below were read with a document-fetch tool. Where a section was returned only as a machine summary instead of page text, that is stated; re-read it on the live page before the first live call.

## 1. Sources read (no API call was made)
| Topic | Page | What was taken from it |
|---|---|---|
| Strict JSON Schema | <https://developers.openai.com/api/docs/guides/structured-outputs> | Rules in section 2. The "supported schemas" and "limitations" sections were read as a summary, not verbatim. |
| Response object | <https://developers.openai.com/api/reference/resources/responses/methods/create> | Status values, usage fields, refusal part, `max_output_tokens`, `store`, `service_tier`. The reasoning item shape was not read verbatim. |
| Data controls | <https://developers.openai.com/api/docs/guides/your-data> | Retention and training defaults in section 4. The data-residency guide was not read. |
| Billing | <https://help.openai.com/en/articles/8156019-how-can-i-move-my-chatgpt-subscription-to-the-api> | ChatGPT and API billing are separate. |
| Prices | <https://developers.openai.com/api/docs/pricing> | Confirmed as the official page. **No price from it is recorded here or in code.** |

## 2. Constraints the gateway follows
- Strict mode: every property listed as required (optional means a union with `null`), `additionalProperties: false` on every object, an object at the root with no root `anyOf`, at most 10 levels of nesting and 5000 properties. Supported keywords include `pattern`, `format` (including `uuid`), numeric bounds and `minItems`/`maxItems`. Support for `minLength`/`maxLength` was not confirmed, so the wire schema omits them and the Zod schemas enforce them after the response. The `uuid` pattern is also omitted; `format: uuid` stays. *(Summary-based; verify.)*
- Response `status` can be `completed`, `incomplete`, `failed`, `cancelled`, `in_progress` or `queued`. A refusal arrives as a `refusal` content part and is not schema-conforming. `usage` can be null.
- `max_output_tokens` includes reasoning tokens. A reasoning model can spend the whole 2200-token budget and return `incomplete`; the call is still billed and the gateway records the reported usage.
- `store` defaults to true. The gateway sends `false`.
- `service_tier` defaults to `auto`, which uses the project's configured tier, and the response can report a different tier. The gateway sends `default` and treats any other reported tier as an uncertain cost.
- `usage.input_tokens_details` can include `cache_write_tokens`. Their pricing was not established, so any non-zero value is treated as an uncertain cost.
- The pricing page lists long-context rates above 272,000 input tokens. The policy therefore rejects a `contextTokens` above 272000.
- `safety_identifier` and `user` are optional and not sent, so no owner identifier leaves the server.

## 3. What the gateway enforces itself
Before a call: a complete, unexpired, non-placeholder policy; a server-side key; an input that fits `contextTokens` (UTF-8 bytes are an upper bound on tokens) plus 2200 output tokens; a reservation of the full context at the input rate plus the output budget; per-call $1, per-user per-UTC-day $2 and global UTC-month $30. The $20 figure is a target shown to the owner, not a stricter enforced cap.

After a call: cost is recorded from reported usage with cached tokens at the cached rate. A different tier, cache writes, malformed or null usage, a timeout or a non-2xx response keep the reservation held, because the real charge is unknown. Any settled cost above its reservation blocks every later call. Results are accepted only when quotes, requirement coverage and evidence IDs match this owner's records, evidence IDs are unique, every selling point cites a confirmed fact and a "ready" direction cites at least one confirmed fact. CV quotes containing an e-mail address or an obvious phone number are rejected (a heuristic, not a guarantee).

An optional top-level `smoke` object (`maxCalls` 1 to 2, `ceilingMicroUsd` up to 500000) adds a lifetime call-count and spend limit over the whole database for the isolated smoke run (Milestone 5B.1). It is not part of normal operation and is meaningless outside an empty smoke database. See the smoke protocol, section 3.

**A held reservation never expires.** One failed request can hold up to its reservation against the $2 daily and $30 monthly sums until the owner reconciles it (section 7 of the smoke protocol). That is intentional fail-closed behavior and a real operating cost.

**Machine validity is not truth.** A well-formed answer can still be wrong or unfair. Quotes can be genuine and the interpretation poor; "gap" requires contrary evidence that no code can check. The owner reads and confirms every proposal; nothing changes the profile automatically.

## 4. Data handling (as documented, not verified for this account)
- API data is not used for training unless the organization opts in.
- Abuse-monitoring logs are kept by default for up to 30 days, even when `store` is false. `store: false` avoids the separate 30-day application-state retention of responses. Zero data retention needs prior approval.
- Data residency options exist but the guide was not read; EU processing for this project is unverified. Do not send private records to the API until the owner has decided this. The first live tests use synthetic text only.
- A ChatGPT subscription does not pay for or enable API calls; the API has its own billing and credits.

## 5. Configure it later (owner only)
Do not paste a key or policy into chat, an issue or Git. Put them in the ignored `.dev.vars` file in the repository folder, then restart the server.

```powershell
notepad .dev.vars
```

The file needs two lines (see `.dev.vars.example`). The sample below is **deliberately invalid**: the model and price version are placeholders, the expiry is in the past and every number is zero. The server refuses it until each value is replaced with one you verified yourself.

```json
{"default":{"model":"REPLACE_WITH_VERIFIED_MODEL_ID","priceVersion":"REPLACE_WITH_RATE_SHEET_REVISION","validUntil":"1970-01-01T00:00:00Z","contextTokens":0,"inputPerMillion":0,"cachedInputPerMillion":0,"outputPerMillion":0}}
```

How to fill it:
1. In your own OpenAI API organization, choose a project dedicated to this app. Confirm in that project which models it can use. Copy the exact model ID; do not guess it.
2. Read the model's current price on the official pricing page for the standard tier. Enter integers in micro-USD per million tokens (USD 1 per million is `1000000`). Use rates that cover every input length you allow.
3. `contextTokens` may be smaller than the model's real window: the gateway refuses any request that does not fit it. Use a size you are sure the model supports, at most 272000. A small value lowers every reservation.
4. Set `validUntil` to a near date you will recheck (for example a month ahead, UTC, ending in `Z`) and update `priceVersion` to the revision you read.
5. Set a monthly spending limit or prepaid balance in the OpenAI dashboard that is at or below what you accept to lose. The settings names were not verified here; find them in the dashboard's billing and project settings.
6. Do not run any live request until you have approved the plan in [AI_LIVE_SMOKE_PROTOCOL.md](AI_LIVE_SMOKE_PROTOCOL.md).

For a future private release, store the same values with `wrangler secret put OPENAI_API_KEY` and `wrangler secret put AI_POLICY` for that environment only.

## 6. Blockers that remain
- Live model access, actual quality, and billing accuracy: NOT TESTED.
- Zero or reduced data retention and EU processing for the project: NOT VERIFIED.
- The summarized sections of the Structured Outputs guide must be re-read before the first live call.
- A reasoning model may need a larger output budget than 2200 tokens; not decided.
- No dashboard-side limit has been set by the owner.
- Reconciliation of a held reservation is a manual SQL step; there is no screen for it.
