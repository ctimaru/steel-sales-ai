# COMPANY-UX2.D.3 — OPS1 Stock staging registration

This is a staging-only extension of the existing protected OPS1 runner and
shared maintenance mutex. No production credentials, new permission, generic
SQL input, application merge, deployment or customer data is admitted.

Source: PR #1656 exact accepted head 7b433902731d0bde6e1589ce0e4bebb6f63082c5, five successful original
pull-request gates. Source bytes and historical aliases are pinned in
sss_ops1_stock_adapter.py. The only planned versions are 20261111143253,
20261111144542, and 20261201122900, in that order. The first two retain the
canonical production ledger identities without modifying the original Git
sources. CARP1 and catalogue D.2 are not included. Partial history, alternative
aliases, dependency drift, nonempty initial stock, changed source or failed CI
stop the operation.

The offline workflow qualifies dispatch isolation, source blobs, synthetic
PostgreSQL 17 rollback, pinned selective CLI, canonical ledger names, all ten
routine bodies/ACLs, two private RLS tables and publication guard. Its synthetic
dependency fixture is not hosted Auth acceptance. The application source's
existing SQL and Chrome gates remain mandatory.

After this registration PR has passed its CI and is merged into protected main,
the repository owner uses Actions > SSS-OPS1 - Stock staging only, branch main,
batch stock-1656, operation plan, empty plan_run_id. The actual successful
redacted receipt is required before a distinct owner apply dispatch with that
plan_run_id. No comments, automatic apply or retry are authorized. APPLY
rechecks the same main, source head, exact manifest, ledger and catalog, performs
a rollback rehearsal, then installs only the registered pending files through
the shared runner. Read back ledger and catalog independently; if uncertain,
stop. No hosted functional acceptance is implied by installation. Production
requires a separately reviewed admission and hosted acceptance. Do not replay
the historical Stock migrations in production.

Coordinate shared runner integration with the existing #1715 EU branch, without
editing or replacing it. The registration changes tooling only; no application
or migration source files are changed.
