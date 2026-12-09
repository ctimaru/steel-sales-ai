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
