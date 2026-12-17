# EU-ENGINE1 Integrated Staging Release

## Scope and live baseline (4 December 2026)

Frozen accepted product candidate #1712 at aa05d527315489b72d00b549b7381f357bedd32a.
Registry net_eu_engine1_integrated_stage.json pins exact 17 migration blobs and
24 required workflow IDs. Staging only; no production scope. Existing owner
foundation and DE intake/cycle versions are present. Targeted history: 3/20
installed. Native DE policy disabled, no active lease; native RO Overture
table exists (zero rows), verified identical to the already restored catalog.
All nine restored relations matched their original metadata; no restoration
or copying data is needed. The missing legacy RO publication crosswalk is
the original 20261105151955_net_ro14c_claimable_web_pilot.sql, definition only.
Adding it gives 17 missing migrations (not 16). No publication function called.
Italy optional F3 sources seed policy, AUTO1 receipts and AUTO3 policy are
absent, and remain unknown; do not install unrelated active Italian crawler
policies simply to display a zero. This targeted dependency inventory is not
a whole-platform schema diff.

## Existing protected OPS1 command (after tooling release)

The new adapter reuses the established staging environment/credential,
owner-only original comment, protected main, exact candidate validation and
shared staging concurrency group. No new secret-bearing PR workflow,
environment, credential, privilege or unprotected dispatch. The tooling
must be accepted and on protected main before the genuine owner event.
Candidate #1712 may be open, or closed only if its exact head is on main.
The existing independent CI protection remains. The previous request to
skip extra review does not waive required CI.

On #1712 the actual repository owner issues an original comment:

`SSS_OPS1_PLAN staging network-eu-1712 aa05d527315489b72d00b549b7381f357bedd32a`

Read the successful redacted PLAN receipt (exact versions and manifest).
Using the existing owner's authorized APPLY command:

`SSS_OPS1_APPLY staging network-eu-1712 aa05d527315489b72d00b549b7381f357bedd32a <plan-run-id> <manifest>`

PLAN reads actual history and catalog; exact selective workspace fetches
only the target's actual history and adds the frozen missing files. Pinned
Supabase CLI 2.118.0 dry-run --include-all must list precisely 17 files.
Older missing migrations precede the already installed independent commercial
version. No version rename, repair, fake ledger, global push or historical
migration replay. Exact state and complete history are bound into manifest.
APPLY rechecks actual live owner comment, candidate, gates, catalog, history
and CA, then rehearses all pending definitions in one rollback transaction,
verifies full catalog, no data change, no activation, no cron. It rechecks
everything again and uses the existing selective CLI apply. Stop on partial
or uncertain history; inspect ledger and reconcile explicitly, never reset
or retry blindly. Existing DE rows, RO seeds and published stock counts must
remain unchanged. No source collection, publication, paid AI or deployment
from this batch. The previous main release budget still applies.

Readback: all 17 exact versions, 24 private RLS tables, two private views,
five owner-only public invoker/guarded private definer pairs (four reads
and F2 restricted operation), native RO publication fence trigger, all
EU/native RO/DE policies disabled, no EU cron, no data in new ledgers,
unconfigured AI budget. Existing optional Italian sources remain unavailable.
Catalog acceptance does not prove a genuine hosted owner session: after
actual staging install, run authenticated F1/F2/F3/G2.B readback and advisors,
then do G2.B2 one-shot pilot with dedicated verified credential and cost
reconciliation. No real pilot on synthetic evidence. G3 remains separate.

## Isolated acceptance

Use the real nine-relation restore DDL without rows, minimal other fixture
dependencies, actual three installed baseline migrations, a CLI-generated
independent later fixture migration and all 17 exact candidate SQL files.
Test actual selective CLI PLAN, all-chain rollback rehearsal, exact CLI
APPLY, unchanged existing synthetic company/RO/DE counts, all default-off
RLS/ACL and readback, local authenticated owner and nonowner denial, and
idempotent no-op PLAN. This is disposable PostgreSQL, not hosted staging.
