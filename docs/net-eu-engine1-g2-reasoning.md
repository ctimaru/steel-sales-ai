# EU-ENGINE1.G2 — European AI Reasoning Engine

## G2.A candidate: constrained reasoning and local strategic agenda

The owner-only Control Center consumes the existing G1 report, with no new
queries or hosted writes. G2 builds a bounded packet containing only known
finding IDs, priority, market, agent, exact allowlisted evidence metric
keys, safe scalar values and snapshot dates. No raw sites, descriptions,
credentials, tenant data, source URLs, F2 tokens or policy internals.
Freshness <=5 minutes; nonfuture dates; cross-finding relationships require
<=60s skew. A digest binds the candidate output to the precise packet.
Max 9 visible findings, max 12 possible relationships, max 3 selected.
Omitted G1 findings explicitly counted; never claim an exhaustive diagnosis.

Model output: exact JSON schema {contract,digest,order,relations}. Order must
be a full permutation of visible findings; P0 precedes P1 precedes P2,
European safety gate first if present. No arbitrary recommendations,
additional metrics or free-text factual claims. The model chooses sequence
within a priority and selects from validated coordination relationships;
the UI renders original G1 reasons/recommendations and server-authored
relationship explanations. Coordination is not causation. No model output
is executed or used as an authorization decision. No tools or web search.

The actual page uses the deterministic fallback ONLY. G2 does not import
the provider adapter; no route, Server Action, schedule or environment
switch can initiate a paid request. UI shows AI not active / budget pending.
The model adapter and model-output visual state are tested with synthetic
fixtures and mock HTTP responses, not a live model call.

## Provider candidate and safety boundary

Read-only catalog verification on 4 December 2026: openai/gpt-5.4-mini,
direct OpenAI endpoint, supports structured outputs, low reasoning, ZDR and
no training. Catalog standard input USD 0.75/M tokens, output USD 4.50/M.
Azure is also listed but not allowed by this candidate. Confirm actual
provider availability, retention and pricing again before a live pilot.
No dedicated project or team budget appeared in the read-only Gateway
budget queries. No budget or key was created.

Use Gateway Chat Completions compatible HTTPS endpoint, fixed model and
provider allowlist, per-request ZDR/no training, schema response format,
no tools, no client retry, no fallback model. Bounded packet 12 KB,
request 20 KB, response 64 KiB, output 768 tokens, 15s timeout (shorter
than reservation deadline when necessary). Reject redirects, non-2xx,
wrong model, incomplete/refused/tool result, malformed content or usage.
Input 20,000 tokens is a post-response acceptance limit, not a verified
pre-tokenizer hard cap. No generated prose in UI. Provider generation ID
and reported usage can be passed only to trusted settlement, not displayed
or logged as a cost. Gateway may make internal provider attempts.

A future trusted service must reserve a one-use slot atomically before
calling the adapter. Reservation contract binds scope/digest/model/provider,
time limit and proposed minimum 25,000 microUSD per attempt; this is a
design proposal, NOT authorized spend or guaranteed worst-case cost.
Reserve and settle are injectable interfaces, not an actual budget
implementation. G2.A cannot activate paid inference. No retry on timeout
or ambiguous result; retain reservation conservatively until reconciliation.
Acceptance requires confirmed settlement and fresh validated plan.

## G2.B — activation gate (not implemented)

Before any actual provider call:
1. Founder approves explicit trial budget and duration, model/provider
   scope and retention; dedicated credential, no BYOK, no broad team
   routing override. Verify current catalog and account restrictions.
2. Use protected maintenance and durable scoped reservation ledger with
   atomic daily/monthly caps, digest/evaluation dedup, idempotency, lease,
   single-flight and explicit owner approval. Do not rely on an env flag
   or provider budget alone: Gateway budgets are soft caps and BYOK is
   separately billed. Reserve conservatively, reconcile actual charges
   by generation ID, never refund an unknown charge prematurely.
3. Prove concurrent reservations, exhaustion, revoke/expiry, partial
   failures, crash and replay, provider accounting and no cross-tenant
   reads. Establish actual pilot price and latency from provider receipts.
4. Only then implement a protected explicit owner request in staging.
   No auto-inference on page reload; no autonomous execution. Real
   authenticated staging acceptance before release.

## G3 — supervised feedback

Record only bounded packet digest/version, model/validated order, safe
selected relationship IDs, timestamps, verified usage and actual charges,
operator feedback and linked operational outcomes. Do not persist raw
provider responses, secrets or raw web content. Measure usefulness and
calibration, without policy self-modification. F3.B provider telemetry
and D2.B.3 RO publication fence remain separate.
