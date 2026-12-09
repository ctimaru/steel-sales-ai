# SUPER-AI1 E.1.B.2.C — durable delivery reservation rehearsal

Parent 59c473a (B.2.B test entrypoint correction); B.2.B acceptance still
pending. This is an independent nondeploying candidate. Reuses the existing
dispatch/message ledger and current last-mile decision rather than creating a
second commercial flow. Private append-only reservation row binds exact
dispatch, tenant, buyer, supplier, message kind, sequence, canonical attempt
key, recipient digest and proposed payload digest. Transaction locks dispatch,
revalidates eligibility after lock and inserts uniquely; competing/replayed
claims lose. Existing retry/reminder preparations deny an unresolved claim.
No timeout, auto-release, status fabrication, queue worker or provider call.
First conservative slice allows one unresolved hold per dispatch permanently
until a future trusted reconciliation contract is implemented. No client
table/core-helper grants. Disposable-only boolean QA bridge for real GoTrue
sessions is NOT production API.

A claim is not proof of explicit user approval or delivery. Client-supplied
digest is only a rehearsal binding. Required next: canonical server-rendered
payload digest tied to reviewed revision and recipient set; trusted server
authority for claim/result, compare-and-set terminal reconciliation with
verified provider receipt/idempotency and webhook correlation, no automatic
retry after ambiguous network failure, caps/retention/cancellation and a
migration/rollback plan. Existing authenticated mark-result APIs and
alternate provider paths require joint review. No new public runtime RPC or
operational migration. Revocation after commit but before external provider
acceptance remains a residual distributed-systems race; no guarantee of
atomic external send. No billing/hosted resources.

## First real Auth execution

Independent public CI on this branch, no browser/build/deploy. Exact local
fresh-fixture check, all providers empty, cron inactive. Canonical add and
launch create only synthetic queues. Two simultaneous real sessions of one
owner contend for the same attempt, require exactly one winner. Wrong tenant,
viewer, address, key, digest and replay denied. Readback exact recipient and
payload hashes, invite/reminder sequences. Actual retry/reminder RPCs reject
unresolved hold; synthetic historical sent-state is not provider proof.
Changed address, same-session revocation and active-plan opt-out deny an
unclaimed queued attempt. Zero provider IDs. No finalization/worker yet.
