# SSS-OPS1.E1 — Network read-only release inventory

Founder requested continuing independent work while production administration is unavailable (4 Dec 2026). OPS1.A/B are operational: commercial D4 staging migration verified. Do not edit the existing commercial runner, change accepted PR #1676, or provision a production credential.

## Scope

- GEO4.C1 (20261203124402): exact old/new claim function hash, policy ceiling, private attempt ledger.
- NET-DE-AUTO1 B/C2 (20261202140313 / 20261202142311): both version names, four private tables and six private routines.
- NET-EU-ENGINE1.C1 (20261204091029): private policy/windows/queue and staging routine, DE structural dependency.

Read-only observation adapter, not an installer. Distinguishes missing, installed_structure, blocked_dependency and drift, including collisions, partial history, unsafe direct API privileges and GEO4 body/ceiling mismatch. installed_structure is NOT full catalog parity, operational activation or authorization to APPLY. Domain-specific runners retain exact review, policy/lease, data/retention, dependency and rehearsal contracts. GEO4 production requires drain, conservative cutover charge and rollback rehearsal. EU C1 and subsequent C2/D/E packages remain under the European release coordinator.

## Usage with an existing authorized read-only connection

Run `python3 scripts/maintenance/sss_ops1_network_inventory.py --emit-sql` to emit the fixed statement. Execute it using the authorized SQL connector or psql read-only transaction. Save only its JSON inventory column in a local snapshot.

```sh
python3 scripts/maintenance/sss_ops1_network_inventory.py --snapshot /path/to/snapshot.json --target-label staging
```

Target label is operator evidence, not independent database authentication; verify source target through the authorized connection. The tool verifies local Git blobs, accepts a fixed metadata shape and emits redacted states. No DB credentials, business rows, or executable SQL input. No hosted secret-bearing job or new deployment path. CI executes the actual query in a disposable PostgreSQL read-only transaction, checks exact blob pins and rejects synthetic partial history and unsafe ACLs.

OPS1.E1 is the inventory foundation. Full shared PLAN/APPLY adapters require domain-specific acceptance; do not activate or reinstall a batch simply because inventory reports missing. No production authorization or new commercial staging receipt is generated.
