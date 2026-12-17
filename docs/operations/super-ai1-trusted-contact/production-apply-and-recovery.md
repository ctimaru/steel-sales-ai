# TCI #1830 — production APPLY review and recovery

**Review only.** No production runner is enabled by this proposal. No customer data,
mail, admission, financial configuration or live database has been modified.

## Frozen inputs

- Merged source: #1830, `19cec13721c6c0c8dd372ea4adfabb582529fc9f`.
- Reviewed migration: version `20261217150358`, CI `50082874359`, artifact
  `17130064529`, SHA-256 SQL `bd5a5ccb4c05dde6661285a6f3f971e58c227a1139c72e52f099b0da15fc7705`.
- Protected read-only PLAN `50089774781`, receipt archive `17133957138`:
  seven catalog checks passed; it explicitly does not authorize APPLY.
- Review archives expire 24 December 2026. Preserve them in the agreed
  protected release storage or generate and requalify new exact packages.
  Do not repoint the adapter silently.

## Protected execution requirements

Use the existing main-only production environment, owner identity and
production maintenance concurrency group. Do not introduce a new release token
or use the Supabase connector for production writes. A production adapter must
verify a fresh PLAN from the same authorized tooling and target, the same
source, migration and checksums, and a distinct one-time APPLY authorization.
The review-only verifier does not satisfy those checks by itself.

Before locking for the installation, check the exact app/release revision,
apply window and recovery capability. In the protected runner, capture exact
definitions, owners and EXECUTE ACL of the three consumers from the target
catalog. Bind the recovery recipe to the package, PLAN and production fingerprint. Publish only
public source references and digests; no definitions fetched from production,
records, credentials or email addresses belong in that artifact. Recheck the catalog and ledger under the maintenance
lock. Install only the one approved migration through the selective OPS1
execution path, with a pre-commit validation and bounded lock/statement
timeouts. Refuse on different fingerprints, repeat migration, other pending
migration, failed validation or unknown result; never blind-retry an unknown
commit. Independent readback must confirm the new routines/permissions and
exactly one ledger entry before any isolated read-only product acceptance.
Do not invoke review, admission issuance, confirmation or transport.

## Recovery

- **Failure before the commit:** Roll back the entire transaction. Verify no
  new routines or migration receipt and that all three consumer definitions,
  owners and ACL match the before-state.
- **Failure after confirmed commit:** Keep the new path unopened. Use a
  **separately approved forward compensation migration**, with its own PLAN,
  readback and ledger version. The generated SQL checks the expected installed
  bodies and new routine EXECUTE grants, restores the exact former consumers
  with `CREATE OR REPLACE`, then drops only the eight TCI routines in dependency
  order using `RESTRICT`. No `CASCADE`, deletion of history, or data rewrite.
  Refuse if anything drifted or still depends on those routines.
- If a readback disagrees or live user activity has intervened, hold the
  release and assess recovery before any next action. Do not replay old
  commands after a partial or uncertain result.

## Evidence and limits

The reviewer ran the exact published SQL in one transaction on isolated
PostgreSQL WASM (PGlite), using the eight production catalog definition bodies
and synthetic schema, no production rows. Tested transactional rollback, a
separate committed installation followed by compensation that restored the
definition/ACL snapshot, and denials of duplicate install, duplicate
compensation and compensation after a grant drift. Body validation of the
minimal fixture was disabled for unmodelled application relations. This is
transaction/catalog evidence, not a second application-acceptance test and
not proof of the protected production runtime. The actual Auth/PostgREST
scenario was already tested by CI; the next distinct check is the selective
protected execution path and its migration-ledger behavior on a disposable
production-shaped baseline.

## Guarded workflow now proposed in #1850

The candidate workflow is main-only, manual and owner-only. It reuses the
existing protected production environment and production maintenance queue.
No dispatch or merge is part of the preparation. No key or certificate is needed.
The three previous full function definitions are reproducible byte-for-byte
from two pinned, already-public sources (verified via PostgreSQL catalog
serialization); if any full definition drifts, the PLAN stops. The workflow
checks identity/owner/EXECUTE ACL independently and does not publish an actual
database snapshot. The receipt contains a recipe and digests only.

For `plan` leave the two other inputs blank. The guarded PLAN qualifies
one generated migration (the pinned source behind pre/post guards in the
same single-file transaction), binds tooling, exact catalog/ledger,
recovery source and complete rollback hash, and publishes **only** a receipt and the public reconstruction recipe. Its log shows the receipt SHA-256. It expires
after 30 minutes or any drift. The older read-only PLAN is an input proving
the exact source, not a permit to run the new workflow.

Only after the new receipt is reviewed and a separate approval is given,
the owner may manually dispatch `apply` with that PLAN's run ID and
`AUTHORIZE TCI APPLY <PLAN run ID> <receipt SHA-256>`. Reuse is refused,
including an earlier failed dispatch. Production writes must also already
be enabled by OPS1. The runner rechecks full replaced definitions,
owners and execution ACL, exact pending file and version, and its own
authorization before calling the canonical selective CLI. If the CLI
reports an uncertain outcome, independently reconcile before doing anything
else. The workflow has no automatic compensation or contact execution.
