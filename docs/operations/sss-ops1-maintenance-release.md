# SSS-OPS1 — Autonomous Maintenance & Release

## Scope and rollout

Founder approved 4 December 2026. OPS1 is shared infrastructure, not an
application feature. First registered batch: commercial-1676, accepted
a538b49bd19f979e8c92e2c0d175389653dd45ab, six exact-head gates successful. Registry admits exact SQL blobs,
not arbitrary commands, URLs or migration names. New domains (Network,
crawler/geo, producer intelligence) require a new reviewed batch adapter with
explicit dependency, state, ACL and recovery contracts. No automatic apply on
push, pull_request, schedule or generic comments. No new Vercel release path.

### One-time administrative setup (not performed by this PR)

Only after offline acceptance and protected merge: reuse the existing authorized
`staging` environment and its staging-only secrets, retaining all protections.
No additional staging variable is required for the exact owner-approved commercial
batch. Production must be a separate environment
`sss-production-maintenance`, restricted to protected main; provision its own
authorized session/direct database URI in environment secret
`SSS_OPS1_PRODUCTION_DB_URL` (port 5432, password percent-encoded), optional
official CA `SSS_OPS1_PRODUCTION_DB_CA_PEM`, then enable
`SSS_OPS1_PRODUCTION_ENABLED=1`. Retain existing protection rules and require
environment approvals where available. Do not copy staging secrets, reuse audit
credentials, print tokens or create a broadly callable privileged RPC. Environment
creation, branch restrictions and secret provisioning need existing administrator
authorization; this code cannot grant itself access. Until those settings are
verified, do not issue hosted commands. A new environment referenced by a job
may be created without protections by GitHub; configure it *before* first use.
No hosted credentials are injected into pull_request jobs. 

## Operator protocol (original owner comment on #1676, not an edit or rerun)

1. `SSS_OPS1_PLAN staging commercial-1676 a538b49bd19f979e8c92e2c0d175389653dd45ab`
2. Read successful run's redacted receipt. Confirm its pending versions and
   manifest. `SSS_OPS1_APPLY staging commercial-1676 a538b49bd19f979e8c92e2c0d175389653dd45ab <plan-run-id> <manifest>`
3. Verify staging receipt, migration history, catalog and advisors.
4. `SSS_OPS1_PLAN production commercial-1676 a538b49bd19f979e8c92e2c0d175389653dd45ab <staging-apply-run-id>`
5. After verified PLAN and authorization:
   `SSS_OPS1_APPLY production commercial-1676 a538b49bd19f979e8c92e2c0d175389653dd45ab <plan-run-id> <manifest> <staging-apply-run-id>`
6. Verify production history and advisors, stage remains default closed.
   Only then coordinate commercial PR realignment (if needed), merge and at most
   one production Vercel deployment per day. Existing protected checks remain.

The command requires the actual owner ID, an original recent comment, protected
default branch, exact current PR head, exact registered workflow blobs and
latest successful runs. Preflight sees no DB credential. Hosted job rechecks the
live command, actual main, immutable candidate and plan evidence. Commands have
a two-hour lifetime; evidence is restricted to successful original runs of this
workflow on the same trusted tooling SHA, within 24 hours. PLAN fetches only
the target's real history into an ephemeral workspace, inserts only registered
pending files, checks exact CLI dry-run list and binds catalog/history/CA/bytes
and staging receipt to the manifest. APPLY recomputes it and checks catalog
and live approval again before the selective CLI push. No ledger repair,
placeholder history, raw SQL command input, secret/row output or unreviewed
migration file. Receipt is limited to hashes, version IDs, counts and run IDs.
Other operators must not run parallel maintenance outside the shared queue;
a catalog/ledger drift or uncertain APPLY stops the procedure. Do not retry
blindly or undo migrations with a reset. Reconcile using authorized maintenance.

Commercial adapter: staging already has C3.B2/B3; production has neither.
Requires both C3 versions or neither, existing RFQ legacy dependency and exact
legacy function hashes, no queued dispatch, closed admissions, private RLS and
facade/private ACL invariants. After D4 verifies default-closed settings and
legacy routing guards; no provider call or pilot enablement. Catalog checks
are not a replacement for advisors or hosted functional acceptance. The initial
offline tests check command/protection, exact gates, target isolation, selective
workspace and catalog rejection. The offline job also uses the pinned CLI and a
fresh localhost PostgreSQL 17 to generate, fetch and apply a harmless fixture
migration exactly once; it asserts PLAN has zero writes. Actual hosted PLAN/APPLY, administrative
configuration and production release remain separate evidence gates.

## Staging connection compatibility (4 Dec 2026)

The first hosted PLAN [47341429711](https://github.com/ctimaru/steel-sales-ai/actions/runs/47341429711) passed owner/CI preflight but stopped at connection parsing, before SQL. OPS1 now reuses the established staging-only guard that normalizes reserved URI password characters while enforcing the exact staging project, session port 5432 and verify-full TLS. Production retains its separate strict URI path. Regression tests use only synthetic credentials; no existing secret is read, changed, disclosed or copied across environments. A new successful PLAN on protected main is required before APPLY.


## Network C1 adapter (staging only)

The `network-c1-1690` batch is deliberately different from the commercial
candidate: C1 is **already merged** at e96fc604, exact original head
37a4caf7282f2e9a62b256a3d31ae1e93315c11b. OPS1 accepts this one closed
merged PR only, confirms its merge is still an ancestor of protected main,
pins its four original workflow blobs and the exact C1 migration on both
the accepted head and main, and checks its SHA256 against the existing
C1 installer. No production target is permitted. The original owner-only
event/authentication requirements remain unchanged.

Once this adapter is on protected main, the actual owner must post a new
comment on merged PR #1690:
`SSS_OPS1_PLAN staging network-c1-1690 37a4caf7282f2e9a62b256a3d31ae1e93315c11b`

After the successful PLAN receipt, the actual owner posts:
`SSS_OPS1_APPLY staging network-c1-1690 37a4caf7282f2e9a62b256a3d31ae1e93315c11b <plan-run-id> <manifest>`

This reuses the existing staging credential/environment, verifies the
original DE prerequisite and exact catalog/history, rehearses the C1
migration with rollback, and applies exactly one version via pinned CLI.
Post-apply verification requires private RLS/ACL, owner, empty queue and
disabled initial policy. No other migration, cron, scan or activation is
in scope. A chat instruction or app-generated comment is not the genuine
owner event; never impersonate it. Further RO/DE and European migrations
require separate pinned batch adapters and staging acceptance.
