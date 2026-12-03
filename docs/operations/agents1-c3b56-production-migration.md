# AGENTS1.C3.B5.6 — Selective production migration package

**03 December 2026: operator-only candidate, offline guards 7/7 PASS. Live CLI plan and apply NOT RUN. No production write or new deploy.**

Production project ecrafjdummcdfycznitx, release 0ae24823c28f0bb9dc2c9f8bbffd3ec908f321d6. B5.5 protected hosted acceptance passed on staging; production service UI remains disabled. No pilot admission, customer-data export, recovery target, credential provisioning or external dispatch authorized by this package.

## Read-only evidence

- Production ledger 698; sorted version MD5 1996b7c911842c205aaa7ee34a569a85; both service targets absent. Staging ledger 459 includes both. Historical 20261018210526 and 20261029165849 already present in production, do not reapply.
- Main migration filename versions 657, production ledger 698; observed intersection 124, main-only 533, production-only 574. These are version-set differences, not proof of unapplied schema changes. Never push the entire Git history or repair the ledger automatically.
- Both environments have the same 138 dependency columns across 12 public tables (names, UDT and nullability; MD5 aca3371e6ad04f515af84c1d454c9bea) and three identical guard function definition digests. Service schema and public service facades absent in production.
- Exact approved Git blobs and SHA256 pinned in runner; no migration content changed.
- Recovery evidence page E3.B and the existing runbook still lack a verified real backup/restore. This must be resolved by the authorized owner/operator; a string acknowledgement is not itself backup evidence.

## Controlled execution

Use only a reviewed checkout of this package, on the approved private operator machine. The existing DE staging runner and STAGING_READY1_DB_URL are NOT a production maintenance path. Do not copy production credentials or history into CI, shared scratch, chat, logs, or repository.

Prerequisites: reviewed operator authorization, Supabase CLI 2.122.0, Git, psql, approved project-specific TLS CA, owner-only 0700 directory on verified encrypted scratch. Set AGS_PRODUCTION_DB_URL (percent-encoded direct/session URI, port 5432), AGS_PRODUCTION_CA_FILE, AGS_PRODUCTION_WORKDIR, AGS_PRODUCTION_OPERATOR_ACK and AGS_ENCRYPTED_SCRATCH_ACK through the private operator setup. Values for non-secret acknowledgements are defined in the source; never attest an unverified condition.

Offline checks: python -m unittest discover -s scripts/maintenance -p test_agents1_c3_production_runner.py -v

From the repository root, run `python3 scripts/maintenance/agents1_c3_production_runner.py plan`. Catalog queries are read-only; the CLI fetches existing migration history to a temporary directory on encrypted scratch and lists exactly the two pending versions with --dry-run. Historical SQL never leaves that scratch. The password stays in the child process environment, not argv. Live TLS/CLI compatibility still requires the actual authorized PLAN; no dry-run or successful connection is claimed here.

Inspect actual plan output and record its SHA256 manifest in the protected register. Before apply, verify a current recoverable backup and independent operator evidence per the recovery policy, confirm an exclusive maintenance window, and supply actual AGS_PRODUCTION_BACKUP_REF, AGS_PRODUCTION_BACKUP_VERIFIED and AGS_PRODUCTION_WINDOW_ACK via the authorized operator context. Do not synthesize these attestations.

Run `python3 scripts/maintenance/agents1_c3_production_runner.py apply --approved-manifest <actual-reviewed-plan-digest>` only after those prerequisites are met. The runner repeats the dry-run, verifies pinned release/bytes/CLI and unchanged ledger and dependency fingerprints, and accepts only the matching manifest. It invokes the official CLI in an isolated history directory, never with the whole repository. After apply, verify exact ledger delta 698 -> 700, six empty private RLS tables, ten invoker facades, private helper ACL and unchanged dependency fingerprints. If anything fails, stop and inspect before retry; no automatic destructive rollback or ledger repair.

B5.7 remains independent ACL/default-deny and advisor verification. B6 is separate authorized activation and pilot governance; production remains disabled even after schema installation. No additional Vercel deployment required.

## Verification limits

Seven local offline tests and Python compilation passed. The local environment had neither Supabase CLI nor psql; hosted dry-run, connection, timeout options, TLS and application have not been tested with production credentials. Obtain operator review and actual PLAN before any APPLY. No new GitHub Actions workflow or production secret has been introduced.
