# SUPER-AI1.B.2.A.2 — Protected recovery package handoff

Refs #1732, #1733. The B.2.A.1 exact-head PostgreSQL rehearsal, maintenance
and P0 all passed (48076939918, 48076939538, 48076939282). Rechecked main
9e108049d404d34eb1de4e83dc88bc63a6fdebf3 (#1735). Staging 489 ledger
versions / 12 of 28 structural controls, production 698 / 28 of 28.
Staging-specific anchors 20261205133136, 20261205160618 and 20261205114850
present with exact names; none found in production. All 25 known legacy
Git/production version identifiers in the release contract absent in staging.

## Package, not active registration

The offline generator pins the accepted review SQL and manifest Git blobs,
checks 13 canonical historical files and uses the project's pinned Supabase
CLI 2.118.0 to create a fresh migration name. It preserves the exact DDL
after the preflight and adds a new staging-only ledger guard. The original
disposable guard and review SQL stay intact. The generated migration and
receipt are CI artifacts until exact output and gates are reviewed; no
ordinary migration or shared runner changes in this candidate.

The dedicated workflow has no hosted credentials, runs PostgreSQL 17.6 in
a disposable service, tests missing ledger/anchor and known historical
overlap rejection, then repeats the 28-point, routine/ACL, IT/RO,
moderation/revocation and rollback acceptance using the exact generated
SQL. Synthetic ledger rows in that container are test fixtures only.
Receipt records CLI filename, source/blob/SHA256 and explicit
registered=false, hosted_plan=false, hosted_apply=false.

## Future writer compatibility

The historical structured facts and PDF rows migrations have non-idempotent
CREATE TABLE/CREATE TRIGGER statements and overlap this reader baseline.
Other legacy scripts contain seeds, grants and writer definitions. The
read-only package does not restore all writer privileges; never replay
these old versions on top of it or repair the ledger to simulate their
installation. Preserve the canonical production history. A future writer
cutover must be a new, reviewed staging-only additive reconciliation,
including missing moderation/seed/queue contracts, exact object comparison,
explicit enablement and rollback. This is not permission to change Niki's
pipelines. The current reader-only package is a candidate until coordination
confirms no competing producer writer install.

## OPS1 registration contract

The current runner has a closed registry; #1734 dispatch accepts only
AUTOFEED5 staging and #1735 adds a dedicated production handoff. #1715 is
still open and edits the shared runner/registry/workflow. Do not fork a
maintenance authorization path or inject this batch into AUTOFEED5.
The independent validate_history / validate_pending hooks require staging,
three exact anchor names, no known legacy overlap, a new CLI version,
and exactly the registered single pending migration. This does not replace
existing OPS1 target/TLS verification or state/receipt binding.

After exact-head package CI:
- Pin actual CLI-generated version and blob in supabase/staging-only/migrations
  after receipt verification; keep outside ordinary migrations.
- Coordinate shared integration: register exact release PR/head, file/blob,
  workflow definition hashes and gates; add batch-specific inventory/preserve
  checks (all 12 relations/23 routines/ACLs, base helper/column fingerprints,
  empty new ledgers), and staging-only dispatch under the existing protected
  main environment and common maintenance concurrency group.
- Require fresh genuine owner PLAN and separate APPLY bound to its manifest;
  verify target project, actual migration history, exact pending one-file
  scope, candidate/gates, revalidate before APPLY, and read back 28/28
  plus exact new history entry and empty new evidence stores. No production.
- Run B.2.A with authorized reserved synthetic Auth users and separately
  governed source data. New empty tables do not constitute industrial
  knowledge or prove authenticated access.

No manual owner comment, no shared file edit, no hosted schema change, no
grant, no AI calls or deployment in this step.

## CLI-generated candidate pinned

Generation run 48079492161, job 147523321480, exact head f47e2ebb591a6cb8f50058421b96a7baf7a303d8:
10/10 unit tests and PostgreSQL rehearsal passed. All three rejection markers
were verified, plus fixture acceptance and rollback. Artifact 16176317973.
Actual generated file: supabase/staging-only/migrations/20261208141703_super_ai1_b2a1_staging_reader_baseline.sql.
Git blob 987f001e9707e7a82d84e5263bed34e59424f597; SHA256 5fd301c4cb6559d52aac90bd03819fb53065ddb870d5f8349c50978a0cb21e0b.
Version was absent from staging at pinning. Receipt is stored next to the
release contract. Subsequent CI regenerates the same content and compares it
byte-for-byte with this pinned file (not the generated timestamp). This does
not register a batch, authorize a hosted PLAN/APPLY, or modify any shared runner.
