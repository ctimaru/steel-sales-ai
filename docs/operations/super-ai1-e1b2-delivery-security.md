# E.1.B.2.B — last-mile delivery security candidate

Parent ce902bc: actual integrated acceptance 48346781506 SUCCESS, 218/218,
grouped/search/add/direct insert denial, legacy/private, revocation,
opt-out, zero queue/messages and teardown. New branch, no release.

Reuse exact source-bound integration generator. Split canonical owner and
producer decision by phase (draft vs already launched/collecting); keep
existing draft-only wrapper and no client grant. For new scoped delivery
still require private RFQ, exact producer/contact/address, active purchasing
authority, module/country, legal/lifecycle, privacy and opt-out. Revalidate
current delivery on canonical retry and reminder prepare before writes,
including current deadline. Last-mile authenticated boolean RPC binds
dispatch owner, tenant, stored address, queued status and idempotency key
(invite/retry or queued reminder sequence) immediately before each of
the three server provider calls. No provider permission given by the RPC.
Existing private/manual and legacy routes retain their entitlement model,
but get the current owner/authority, deadline and suppression checks too.
No real migration; candidate SQL generated only in isolated QA. Exact
retry/reminder source and ACL checks before any DDL. Missing RPC fails closed.

This is not atomic with the external email provider; revocation between
the final read and network transmission is a residual race. A durable
outbox/claim contract with explicit idempotency and audit is the longer-term
solution; never claim absolute post-provider revocation. Need real local
Auth positive/negative delivery tests, browser and synthetic scale timing,
full release gate and reviewed migration. No actual external messages.

## Dedicated free acceptance execution

Added exact-ID lookup in the same scoped search and a canonical RFQ page
fallback only when the Network feature is enabled. No scope from the URL;
scoped starting supplier remains unchecked. Separate fixture draft for visual
acceptance, actual browser Auth and picker/search, IT scope and out-of-scope
link, EU explicit add/reload/review/cancel, Free/expired UI, 14 viewport capture
hashes (no upload). A separate disposable delivery draft and actual launch
RPC produce only a synthetic queue; all provider bindings and invite secret
are empty and all cron inactive. No UI send action. Retry/reminder positive
preparations, historical sent-state fixture (not a provider response), current
attempt/address and owner, same-session revocation, independent opt-out after
local synthetic reactivation; denied attempts must not mutate ledger. No
provider IDs. Benchmark 2 vs 1002 published synthetic producers with verified
company channels, five warmed measurements per case, no production SLA claim.
Original integrated gate repeats even if visual fails; independent delivery
gate is not skipped for benchmark failure. All outcomes still mandatory for
overall success. New workflow is bounded to this branch, standard public CI,
no artifact upload or hosted install. Human visual review remains open.
