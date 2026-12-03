# NETWORK-GEO4.C1 — Exact production cutover

## Released and verified

- C1 version `20261203124402_net_geo4_c1_attempt_budget.sql`, Git blob `c7dd4304c1e009deb2c12c5866fac854947631ab`. PR #1679 merged at `cc24b1a6e146bc190aa53a4e6b3753b33bf0d07e`; [post-merge P0](https://github.com/ctimaru/steel-sales-ai/actions/runs/47135143105) SUCCESS.
- [Staging PLAN](https://github.com/ctimaru/steel-sales-ai/actions/runs/47131769984) and [APPLY](https://github.com/ctimaru/steel-sales-ai/actions/runs/47132934941) SUCCESS. Independent readback: 462 migration versions, C1 exactly once, private ledger empty and RLS enabled, postgres-only table ACL, service-only claim RPC, new body MD5 3c9fb10ad8a1a66be0385cf35164acd8, structural ceiling 1,000, disabled policy 360 and no related cron jobs.
- Production read-only preflight on 3 December 2026: 698 history versions, latest 20261201153632, no C1 history or table, exact old body MD5 bad44427487ede51054d345885ee0e0b, old ceiling 480, active cap 360, no fresh (<2 hours) or future leases. 40 current Rome-day latest lease rows, conservative cutover charge 50. Counts are snapshots, not authorization or promises. 40 valid sourced companies, 39 with published locality. Overall 1,099/5,114 localized (21.49%), 1,458 below 50%. No production changes made by this preparation.

## Authorized operator path (no new credential ingress)

The existing GEO4/DE hosted maintenance runners are deliberately staging-only; never point them at production, reuse their credentials, or repurpose the read-only linked CLI audit secrets. The connected migration API generates a different history timestamp, so do not apply C1 via that API or insert history rows by hand. Do not globally push or repair the legacy migration history.

Use an already authorized production maintenance terminal after this tooling has passed CI/review and merged. Checkout clean current protected main, authenticate GitHub CLI using the operator's existing authorization, and use Supabase CLI 2.118.0 and psql. The operator sets `GEO4_PRODUCTION_DB_URL` using the existing authorized production direct/session pooler URI (port 5432, percent-encoded password) in their terminal's protected secret mechanism; never paste credentials into chat, issues, Notion, logs, or tracked files. Optionally set official project CA PEM through `GEO4_PRODUCTION_DB_CA_PEM`; the reviewed bundled public roots are the fallback. No new production secret or GitHub Environment is configured by this PR. No secret-bearing workflow or automated apply on push/comment.

From the protected checkout:

```sh
python3 scripts/maintenance/net_geo4_production_cutover.py
```

This checks the exact merged C1 release, successful staging and post-merge P0 run, current protected main and clean checkout, CLI version, fixed production target/TLS verify-full, original RPC owner/body/ACL, private policy-table owner/RLS/ACL/policy and trigger catalog, and drained crawler. In a bounded rollback transaction it rehearses the exact migration and checks the new ledger's cutover rows/charges and schema, verifies that rollback leaves state/history unchanged, fetches the actual already-applied history into an ephemeral workspace, verifies exact version set, and dry-runs **only** C1. The manifest binds target, release, current tooling, CLI, CA, immutable SQL, history and aggregate source state/day. PLAN has zero committed writes. No company or history SQL is exported.

Only after current PLAN success and explicit authorization to migrate production:

```sh
python3 scripts/maintenance/net_geo4_production_cutover.py --apply-manifest <successful-production-plan-sha256>
```

APPLY rechecks the manifest, rollout evidence and worker drain, takes the existing claim advisory lock, pauses the existing policy (unchanged 360 cap and owner metadata), and verifies the pause. It rechecks current main/history and the sole pending migration before the official CLI push; checks exact history addition, new claim hash/ACL, RLS and conservative ledger; resumes only the previous 360 policy after verification and worker-idle check. No automatic 480 increase, no new cron, no direct publication. Rome-day rollover or concurrent state/history changes require a fresh PLAN.

## Stop and recovery

If APPLY stops before the pause, no policy change. If it stops after committing the pause, leave it disabled until an authorized operator reads the actual schema, history, policy and ledger. Do not repeat APPLY blindly. If C1 was committed, verify exact version/new RPC and private ledger, then resume prior 360 under the same advisory lock with reviewed SQL and explicit authorization. If no C1 was committed and the old function/history are unchanged, restore previous policy under the same lock only after verification. If history or schema is partial, stop for reconciliation. Never drop ledger, edit history or reset production as recovery. Retain the protected backup/recovery procedure.

## GEO4.C2 — 480 first, not automatic

After production C1 readback and resumed 360, verify a genuine non-duplicate scheduled crawl (not a synthetic/manual loop), that each accepted lease is charged once, no unexpected RPC/record rejection, same publication and ISTAT guards, and actual maintenance-published facilities. In the first two real 20-site cohorts the evidence rate changed from 25% to 55%; different cohorts, not sustained performance evidence. The latest observed claims were at 12:53 UTC; 48 configured slots are not verified throughput. Establish actual schedule continuity and new-attempt ledger evidence before separately authorizing and updating the cap to 480 under the existing advisory lock. Then read back the active cap and monitor actual attempts, evidence, unique published localities, and denominator growth. Do not raise to 720/1000 without measured results. At 48 slots ×20 sites the theoretical maximum is 960, so the final 1000 target also needs a separately reviewed bounded per-run increase.

Current blocker: this chat has no verified authorized production CLI session; the new operator tool cannot be executed against production here. Offline CI is isolated PostgreSQL 17 only. Do not infer production installation from the merged migration or staging readback.

Review hardening: the production snapshot and all subsequent state guards require the RPC owner to be postgres and the policy table to match its observed postgres-only ACL, enabled non-forced RLS, zero policies and zero custom triggers. Local SQL acceptance deliberately changes these catalog properties in rollback transactions and confirms rejection. No database changes in production.
