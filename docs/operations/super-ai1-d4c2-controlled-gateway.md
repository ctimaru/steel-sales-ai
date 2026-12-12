# SUPER-AI1.D.4.C2.A — Controlled Gateway and authenticated plan review

## Status and scope
Stacked on #1743 exact 59e5bd387beb162806db30fc94a1d843903db79f,
[CI 48158342809](https://github.com/ctimaru/steel-sales-ai/actions/runs/48158342809):
177/177 tests, strict TypeScript and synthetic Chrome passed.
This increment prepares a real provider transport, durable ledger candidate,
authenticated server composition and optional same-composer review. Nothing
is mounted on the workspace page; the concrete committed PostgreSQL driver,
narrow runtime role and deployment configuration are not provisioned.
No inference, spend, secret creation, schema installation, merge, deploy
or flag activation is authorized by this branch.

## Model and transport
Candidate verified in the Vercel Gateway live catalog on 2026-12-08:
openai/gpt-5.4-mini, direct OpenAI endpoint, structured output, reasoning,
ZDR and no-training capability. Catalog standard input USD 0.75 / million,
output USD 4.50 / million; these are catalog rates, NOT reconciled charges
or guarantees of the actual price, compliance or available account capacity.
Use the existing provider-compatible HTTP pattern rather than upgrading SDKs.
The direct documentation fetch was unavailable; live response shape and
provider routing still require acceptance under the dedicated credential.

Server-only POST to fixed Gateway endpoint, no model/tool fallback or retry
at application level, provider allowlist openai and request ZDR/no training
options. External input must equal the exact separately approved synthetic
packet digest (model, provider, instruction, schema, limits, typed input).
No tenant/user/row IDs, notes, prices, files, source text or history in the
provider packet. Raw objective is only permitted if it matches the synthetic
packet. Model proposes a typed plan or clarification, never facts or grants.
Reject unexpected model, truncated/refused response, tool call, malformed
plan or usage outside acceptance bounds. 8 KB request, 64 KB streamed
response, 15s provider timeout, max output 768 tokens and max input usage
8000 tokens. Input token limit is checked after the response, not an
absolute provider billing bound. One attempted application request only.

## Durable spending gate (review SQL, not a migration)
Independent non-exposed schema sss_super_ai1_pilot, no default grants to
public/anon/authenticated/service_role; no use of the EU/Niki admin ledger or
credential. Default disabled. Exact actor/company and synthetic packet plus
credential binding, operator privacy/provider attestations, explicit
trial expiry and cap. Proposed design ceiling only: USD 5 trial/month,
5 admissions per UTC day, seven-day trial and attestation no older than
24h, USD 0.025 reservation per attempt. These values are NOT an activated
budget. One unresolved slot globally, row lock and unique index. Atomic
admit/dedup by request and approved packet; no reset on process restart,
new row IDs or trial. Committed claim before HTTP; no automatic retry
or release of an ambiguous claim. Metadata-only receipt; invalid output
also holds the slot. Operator reconciles actual authoritative generation
and cost to credential, rounds up microUSD and latches off on overrun.
Unknown charge remains held; zero only for never-claimed not_sent or
authoritatively reconciled cost. Provider budgets can be soft; reservation
is not a hard external billing cap.

Four fixed parameterized operations for the eventual function-only runtime
role: reserve, claim, record receipt, consume review. Each must independently
commit using READ COMMITTED; no provider call inside SQL transaction.
No new app SQL driver/package/lockfile because the npm registry is not
reachable from the current environment and no existing frontend PG driver
was found. Do not mount an arbitrary SQL endpoint or reuse a service key.
Before installation, verify actual staging environment, exact ledger baseline,
dedicated owner role, non-exposed schema, narrow runtime grant, no inherited
privilege, actual Auth/role, data permission and key-specific provider budget.
The SQL file is intentionally under supabase/review, not migrations.

## One workspace and review
Canonical B.2 fresh Auth/write role/PRO readers, D.4.A actor gate plus
separate D.4.C2 staging flag, one exact synthetic actor and digest.
Separate dedicated Gateway key. No production, shared key or automatic call.
Optional action ports on existing composer, never another chat/editor.
Explicit "Pianifica: ..." / "Plan: ..." followed by typed proposed plan
and user "conferma piano" / "confirm plan" or cancel. No provider or evidence
call on page load. Preview shows exact row count/territory/search cap and
hypothetical thickness. Execution requires durable single-use prior
plan digest bound to normalized input (including row IDs), actual actor,
attempt ID and active trial. New material intake, stale row/locale/country
or cancel clears local review; confirmation cannot re-run the model.
Canonical D.1 calculations, D.3 authorized evidence and source-backed
strategy, max 4 distinct evidence pages or 3 with strategy, unchanged
bill, no structural equivalence or availability confirmation. Render
coverage in same panel and strategy summary in current transcript.
No saving, selecting recipients, RFQ dispatch, purchase or training.

## Acceptance and next gates
CI: previous 177 tests plus dedicated transport/approval/runtime fixture
tests; strict TypeScript; disposable PostgreSQL 17 ledger/ACL acceptance;
Chrome same composer, review/cancel/stale revision, no writes. All provider
responses and rows are synthetic. Complex evaluation scenarios: multiple
sections and consolidation, split candidates, hypothetical alternatives,
ambiguous thickness, malicious/unsupported tools, stale plan, revoked PRO,
exhausted or uncertain budget. Tests verify contract and tools, not actual
model reasoning quality. Report exact-head evidence separately.

D.4.C2.B: approved isolated PostgreSQL installation and function-only driver
binding through OPS1; verify actual runtime privileges and rollback. Provision
separately approved synthetic company/actor, dedicated limited key, exact
privacy/provider attestations, real Auth/RLS and one-use review; bind
same-composer server actions only after safe driver. Founder explicitly
authorizes actual monetary budget before one live request. Record model,
provider, token usage, actual charge and independent reconciliation;
do not retry until reconciled. Only then assess live benchmark quality and
visual acceptance. Keep D.4.B deterministic fallback and all other gates
(B.2 recovery, C.3.3, P0, PDF pilot) separate. Niki unchanged.
