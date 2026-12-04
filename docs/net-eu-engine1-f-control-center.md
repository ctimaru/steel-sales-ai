# EU-ENGINE1.F — European Discovery Control Center

## F1 — Read-only owner monitor

Entry: Platform / Discovery aziende / Control Center europeo.
Route: `/platform/company-discovery/europe`. Uses the existing Platform shell,
owner predicate, session-bound server client and a fixed aggregate RPC. The
private SECURITY DEFINER projection verifies the current active owner using
auth.uid on every call; public entry point is SECURITY INVOKER. The browser
has no direct access to private queues, leases, receipts, source URLs, SQL
errors, job commands or execution functions. No grant to service_role.

Metrics:
- Network published, nonarchived companies by IT, RO, DE, other: current
  canonical stock, not an attribution of historical publication to crawlers.
- EU ready: structurally prepared pointers, not legal entities or final rights
  clearance. Held: held pointers; national backlog is the existing E2 definition.
- Handoffs: actual national receipts; never label a handoff a publication.
- Windows/observations/pointers in rolling 24h: source processing volume, not
  unique legal entities. Native crawl attempts in rolling 24h are attempts,
  not verified firms. Daily quota windows use UTC. Seven days chart uses
  calendar UTC, including today's partial day. Render timestamp in Rome.
- Plan: E3 allocator on current E2 policies and readiness; never execution
  authority. E3 periodic policy, route policy and cron configuration are
  separately reported. Registered cron does not imply external worker health.
- Cron failure count is only for the exact canonical job and matching runs,
  separate from errors retained in E3. Absence of telemetry is unknown.
  Missing migration, malformed payload or RPC failure => unavailable, not zero.
- Italy remains independently operated; link to existing Italian monitor.
  No unsupported inference about other markets, API spend or actual runtime.
  No automatic browser polling; explicit refresh.

Acceptance: real isolated PG17 migrations and original owner foundation;
non-owner/missing/revoked identity rejected (including direct private call),
read-only transaction, correct counts, no raw source/credential exposure, cron
catalog absence/conflict, strict frontend parser, actual view rendered with
isolated SQL data at 1440/390/320 and unavailable state. This is not a hosted
authenticated browser acceptance or a production performance benchmark.

## F2 — Controlled operations (implemented candidate)

- Reuse the same owner guard in server action AND inside a narrow database
  command boundary. No service credentials in web code. Separate read and
  write contracts; preserve all E2/E3 authoritative checks.
- Allow safety-reducing operations only initially: pause periodic dispatch,
  reduce current authorized cycle cap, change relative weights within 1..3
  for already attested markets. An operator must see old/new value and
  explicitly confirm. No resume, new country, quota increase, extension of
  authorizations, cron registration, native policy enablement, publication or
  policy bypass via this UI. Those stay in protected maintenance.
- Use one coherent revision/expected-state token; validate fresh owner,
  explicit action allowlist and parameters in DB. Serialize with periodic
  and EU locks in established order. Reject stale, duplicate/conflicting
  request, invalid expiry or out-of-range values. Append bounded immutable
  audit receipt with actor, action, old/new, timestamp and reason; no raw
  evidence or tenant data. Exact replay idempotent.
- Acceptance: anonymous/non-owner/stale/revoked denied; no execution grants;
  pause blocks next cycle and cannot make an in-progress transaction partially
  succeed; lower cap cannot raise effective allocation; weight change cannot
  override market/global policy; concurrency tests, rollback, accessible
  confirmation and refresh. Reenable requires independently verified runtime.

### Implemented contract and operating limits

F2 exposes only `net_eu_engine1_owner_operations()` and
`net_eu_engine1_owner_operation(jsonb)` through the authenticated invoker
wrappers. The private command checks current owner and locks the active
authority row after acquiring the established scheduler and native locks.
Application audit is append-only; the history projection is capped at 12
receipts and contains no actor UUID, raw sources, or policy internals.
The database records actor UUID for maintenance audit.

The expected-state SHA256 digest covers configuration and revisions, including
E3 runtime fields and national expiry. It is not authentication. A confirmation
expires after five minutes, and exact replay of an already committed UUID
returns the original result without another change. Unknown outcome in the
browser requires checking the ledger before creating a new request.
A pause stops future **periodic** dispatch only; separately authorized E2
maintenance and independent native workers are not disabled. Lower cap changes
only E3 automatic cycle capacity; E2/global/native limits still apply.
Relative weight changes require current attestation and all applicable
authorization gates, invalidate outstanding E2 plans, and never raise a quota.
No cap increase, resume, authorization renewal, new country, schedule,
publication or native worker control from the page.

GET previews perform no mutation. POST requires a current expected-state token,
explicit checkbox, selected reason and a fresh owner session. F1 telemetry and
F2 policy reads remain independent. Missing F2 backend hides all command
controls; if only F1 telemetry fails, a verified F2 pause remains possible.
All commands still require real hosted acceptance before release.

## F3 — Operational Intelligence

F3.A implements the independent owner-only SQL projection and responsive
view. It does not depend on C1/E2/E3 being activated. A missing national
ledger returns null for that group, not a fictitious zero; canonical
published stock is always the nonarchived published catalog.

- Italy: actual SEED1 domain states (staged, claimed), latest index harvest,
  last domain claim and Rome calendar day quota. The domain register stores
  the latest claim per domain, not all attempts. Exact discovery run scope:
  country IT, source_type other, source_reference net-it-seed1. Aggregate
  completed and other finished runs, reported candidates/skips/errors/matches,
  measured median completed-run duration and sample count. Partial missing
  count fields return null. AUTO2 review records and identity-supported
  outcome rate (not distinct entities or conversion to publication).
  AUTO1/AUTO3 distinct company receipt union; separate ledger counts and
  AUTO3 Rome-day cap. The current stock and historical publication receipts
  have different definitions.
- Romania: native RO AUTO1 claim and finish ledgers, outcome counts,
  median claim-to-finish duration, current policy; legacy evidence register
  separately labeled as latest records by seed, not attempts. Publication
  links are historical receipt counts; no inference that EU dispatch produced
  those publications. EU-origin publication fence D2.B.3 stays in place.
- Germany: native DE claim/finish counts, supported outcomes, failures
  (unreachable/expired lease), median claim-to-finish and policy. No
  publication attribution ledger in this scope, so historical flow is null.
- Rolling 24h windows for observed activity, seven Rome calendar days for
  distinct publication receipts; current day partial. A claim and a finish
  may be in different windows. Yield is supported / settled evidence
  outcomes (or supported / review records for IT), never a guaranteed
  publication rate. Undefined denominator is null. No cross-country ranking
  on noncomparable denominators. Native policy daily quota windows are UTC.
- Operational health: measured last claims, completions, review/harvest
  timestamps, errors and sample counts. These prove recorded activity,
  not real-time uptime. The dashboard does not invent a health status.
- F3.B remains a dependency: connect authoritative provider runtime
  telemetry and actual billed charges with source, period, environment,
  service scope, currency and freshness. No provider credentials or new
  network calls in F3.A; no actual billing ledger identified. Existing
  estimated_cost_usd is an estimate, not billed cost. Do not mix it with
  actual spend or compute a cost per publication from incomplete data.
  Until an approved read-only provider integration is present, both
  provider_runtime and billed_cost are null. Do not create a false zero.
- Security: authenticated owner gate inside private SECURITY DEFINER,
  public SECURITY INVOKER wrapper; no raw sources, identifiers or grants
  on tables. No policy changes, cron, scanning or publication. F1, F2
  and F3 reads remain independent. Missing telemetry cannot block F2 pause.
- Acceptance: real native and owner foundation migrations, isolated
  schema-compatible IT fixture matching live catalog, missing ledger,
  exact scope, future exclusions, partial/null counts, duration samples,
  deduplicated receipts, read-only and revoked/nonowner checks, parser
  Rome midnight tests, actual responsive UI. Hosted data readback,
  permissions and query latency still require staging acceptance.

## Release and maintenance

F1 is default read-only, with no scheduler registration or hosted writes.
The current consolidated predecessor #1702 is an accepted fallback.
Install only exact pinned migrations through approved OPS1 staging batches,
measure real query latency and cron history availability, validate owner login
and non-owner denial, and check desktop/mobile in staging before production.
The founder waived extra independent review, not mandatory protected CI or
production deployment budget. No manual duplicate crawler run.
