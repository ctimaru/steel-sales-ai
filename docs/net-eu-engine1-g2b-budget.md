# EU-ENGINE1.G2.B — AI Budget & Controlled Activation

## G2.B1 durable ledger candidate (disabled by default)

Founder continuation of proposed USD 5/month and maximum five analyses
per UTC day is the design scope. Treat actual authorization as a separate,
target-verified maintenance act; no hosted charge, key or policy change in
this PR. Pilot-only maximum seven days, fresh provider attestation at most
24h, trial cap USD 5 in addition to calendar month cap USD 5. All new trials
must be explicitly approved, pause or expire the preceding one, and cannot
reset UTC day/month totals or bypass an unresolved attempt.

Private RLS tables (no app/service-role grants): immutable trial approval
history, singleton admission policy (default disabled, no active trial),
policy events (authorize/pause/overrun), reservations/receipt/reconciliation.
Only DB maintenance owner can execute invoker writes. All mutations take the
same row lock in READ COMMITTED; one unresolved slot globally also enforced
by a partial unique index. Trial owner authority rechecked under row share
lock at authorization/reserve/claim and accepted receipt. Authorization
requires exact staging ref string, explicit revision, approval UUID,
credential binding and provider attestation SHA, bounded expiry and active
owner. These are maintenance attestations, NOT cryptographic proof of the
database target or actual provider key; future protected runner must verify
them against actual environment, dedicated credential and budget before
calling authorize. No public activation or spending RPC.

State machine:
- reserve: one committed slot, explicit request UUID unique globally,
  packet SHA and semantic SHA (ignore snapshot timestamps; include actual
  evidence values, IDs, priorities and relation IDs) unique per UTC day.
  Deny if revoked, paused, expired, wrong binding, near midnight, duplicate,
  unresolved, cap or monetary budget exhausted. Count every reservation
  against day cap including safe not_sent. Reserve 25,000 microUSD ($0.025).
  Lease <=55s, bounded by evidence, trial, attestation, UTC day.
- claim: exactly one private token before sending, rechecks policy, binding,
  owner and expiry; must commit before network. Pause/revocation prevents
  future claims, cannot undo an external request already claimed/in flight.
- record: exact id/digest/token, receipt metadata only; not_sent only if
  never claimed, sending -> uncertain or response_received. Replays exact
  receipt only. Late or revoked response recorded but result not accepted.
  No raw prompt, model response, credential or tenant data in ledger.
- recover: expired unclaimed -> not_sent; expired claimed -> uncertain.
  No auto retry; ambiguity remains blocked across day, month, trial, restart.
- reconcile: trusted operator verifies authoritative generation and actual
  USD charge against dedicated credential logs. Match generation ID if
  known, exact credential binding, evidence hash and decimal amount.
  Store exact provider amount and conservative rounded-up microUSD charge;
  no estimate, no assumed zero, no refund without provider evidence.
  Unknown generation must be recovered from authoritative provider evidence;
  if unavailable, keep held. Larger-than-reserve charge recorded and latches
  admission off; no auto re-enable. No hard guarantee on external billing.

Owner read-only RPC gives aggregate policy state, day reservation count,
monthly confirmed/reserved microUSD, trial booked, global unresolved,
expiry and attestation. UI explicitly shows unavailable ledger, not zero,
and no action buttons. Scope is G2 provider-reconciled charges by admission
UTC month, not total platform invoices. The console remains deterministic
even if a trial is authorized. No new scans, policy changes to crawlers,
publications, cron, paid requests or deployment.

## G2.B bridge

Maintenance-only TypeScript bridge binds existing runReasoning reserve/
generate/settle contract to the real private SQL functions via parameterized
owner connection. Caller must commit each operation independently BEFORE
network, never wrap the sequence in one transaction. Explicit request ID,
credential binding, one-use closure, committed claim, exact receipt.
Ambiguous DB response after claim does not allow not_sent. Provider failure
holds reservation; no retry. Valid result returned to trusted caller only
after receipt committed and accepted; actual charge still separately pending.
No page/route/action imports, env activation flag, credential creation or
default key. Test bridge on real disposable PG17 with mock HTTP only.
Production driver/target verified CLI and dedicated key not supplied here.

Provider $0.025 reserve is conservative admission, NOT hard cost guarantee.
Gateway budgets are soft caps, BYOK separate, provider attempts may cost
more, 20k input tokens post-response acceptance limit. Keep one unresolved
request globally and stop on overspend. Trial 5/day for seven days implies
at most 35 reservations, $0.875 planned reservation volume before actual
cost; actual charges reconciled only via provider records.

## G2.B2 protected activation (pending)

Prerequisites: merged exact migration installed via approved owner CLI;
real staging target verified (not only a caller string); current owner
approval and reviewed operator tooling; dedicated key with provider-side
USD 5 cap, no BYOK, confirmed ZDR/no training, fixed model/provider, scoped
routing and actual generation/cost lookup; explicit one-request pilot.
Do not change unrelated Gateway team/project budgets. Store key in approved
secret manager, never in code, logs, artifacts or chat. Reconcile actual
charge before any second request. No paid inference until these controls
are independently verified in staging. No public route or automatic call.
Then G3 supervised feedback and linked operational outcomes.
