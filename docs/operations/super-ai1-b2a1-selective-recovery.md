# SUPER-AI1.B.2.A.1 — Selective reader baseline rehearsal

Refs #1732, #1733, B.2.A runbook. Read-only catalog reconciliation, 8 December 2026.
Pinned main: 7e32213ad0cfd0d1801f76fcfb7f0afd6be5ed0b.
Previous B.2.A exact-head gates: P0 48074457604 and maintenance 48074457646 SUCCESS.

## Recovery scope and evidence

The prior hosted readiness probe was 12/28 staging and 28/28 production.
Production catalog metadata identifies a reader dependency closure of 12
private relations, 23 routines and two integrity triggers. The two additional
private relations are net_eu_tubifici1_identity_evidence (foreign keys) and
network_producer_structured_fact_events (append-only moderation ledger).
Thirteen existing base tables and 50 selected columns were checked in both
databases. Types, nullability and RLS match for these columns. The three
authorization helper bodies match by MD5 in both databases. Staging is missing
all 35 recovery objects (12 tables + 23 routines) at the observed snapshot.
The full discovery-candidate table differs in an unrelated
publication_actor_type column; do not infer general schema parity.

The review SQL is extracted from the scoped production catalog definitions,
including full columns, keys, constraints, indexes and the two canonical
structured-fact triggers. No business rows, seed INSERT, backfill, historical
migration repair, event writer, crawler runner, cron, provider or AI activation.
Existing relations and helper routines are checked, not replaced. The candidate
intentionally grants only the required authenticated reader executions;
new tables and their sequence are owner-only and no new service_role privileges
are granted. This is a more restrictive **reader-only** baseline, not a complete
restoration of every production writer or all production privileges.

Files:
- supabase/review/super_ai1_b2a1_read_baseline.sql (disposable rehearsal only)
- scripts/maintenance/super_ai1_b2a1_manifest.json (object/column/body contract)
- scripts/maintenance/fixtures/super_ai1_b2a1_*.sql (synthetic prerequisites,
  lifecycle placeholders, catalog verification, permission and rollback tests)
- .github/workflows/super-ai1-b2a1-rehearsal.yml (PR-only, PostgreSQL 17.6,
  fixed database, no network database credentials or secrets)

An initial unreferenced generation had an ambiguous SQL alias for nullability.
The final candidate uses explicitly named booleans, 43 required and seven
nullable base columns. All 50 were re-read in both hosted environments.
The review SQL denies execution outside the named disposable database and
transaction-local rehearsal marker. Do not remove the guard to run it hosted.

## Acceptance

The dedicated CI must pass on the exact candidate SHA. It verifies the
fixture 12/28 -> 28/28 structural inventory, all 12 table counts/constraints/
indexes/triggers/ACLs and all 23 routine body hashes and permissions, missing
rehearsal marker rejection, actual PostgreSQL authenticated-role SQL paths on
synthetic IT/RO companies (not genuine Supabase Auth sessions), positive
documented candidate and catalog queries, denied Italy-to-RO, free, foreign
tenant, anonymous and direct private reads, source moderation and entitlement
revocation, and rollback of recovery objects and fixture rows. The synthetic
lifecycle functions exist solely for the 28-point structural probe and are not
evidence of hosted auth or application acceptance. No source download or actual
industrial match in this CI. Passing requires SUPER_AI1_B2A1_REHEARSAL_PASS
and SUPER_AI1_B2A1_ROLLBACK_PASS, not only a green P0.

## Protected OPS1 handoff (not yet authorized/registered)

The current #1734 workflow dispatch permits only the AUTOFEED5 recovery and
phase1 batches. #1715 already edits the shared maintenance runner and registry;
do not change them from this branch. Before any hosted execution:

1. Acquire exact-SHA PostgreSQL rehearsal + P0 success and review the reader
   baseline with the owners of the staging Network/OPS1 work.
2. Reconcile all historical migrations and writer lifecycle against the new
   reader-only baseline so future full installs will not collide. Verify
   no new privileges for existing crawler actors, and no new data paths.
3. Produce an official staging-only recovery migration via the approved CLI
   generation path (new version, not impersonating old history), with the
   reviewed production catalog fingerprints and exact target preconditions.
   The disposable SQL is not that migration and must not be used directly.
4. Register only this immutable batch and specific staging target in OPS1;
   exact candidate SHA/blob and gate checks; protected owner event/dispatch,
   TLS target verification, closed SQL scope, shared maintenance concurrency,
   redacted PLAN/receipt, distinct APPLY from actual valid PLAN and post-apply
   catalog/ACL/ledger readback. Keep production and AI disabled.
5. Confirm 28/28 on real staging, then use the existing B.2.A authenticated
   harness with three reserved synthetic users and authorized first-party
   industrial evidence. No customer data copy, no real RFQ or paid inference.

No hosted SQL was executed except read-only catalog queries. No migration
ledger, grant, deployment or staging data changed in this checkpoint.
