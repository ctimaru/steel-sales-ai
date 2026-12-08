# OPS1.D: AUTOFEED5 staging without issue comments

This entry point uses the existing maintenance runner and secrets. It does not
activate a crawler, edit production, deploy, change branch protection, mint a
credential or approve a new release. The prior issue-comment entry point remains
unchanged. This is staging-only: production still needs its separate protected
route and verified production-side evidence.

## Run after this workflow is on protected main

At [Actions → SSS-OPS1 - AUTOFEED5 staging only](https://github.com/ctimaru/steel-sales-ai/actions/workflows/sss-ops1-autofeed5-staging.yml), the Platform Owner must select `main` and use **Run workflow**. The actor is checked by GitHub user ID as well as login; bot, external actor, another workflow, non-main ref, unprotected ref and reruns are rejected. No issue comment is used on this path.

1. Run `plan` with batch `autofeed5-recovery-1724`, leaving `plan_run_id` blank.
2. After the run actually succeeds, review its `sss-ops1-receipt` artifact and confirm the expected pending recovery version `20261205160618` (or its existing installation if an intentional no-op). Start a new `apply` for the same batch, entering only that PLAN's numerical run ID. The runner downloads the completed PLAN from the exact workflow, checks the receipt and recomputes its manifest against current inputs and database state. The artifact and run must be less than 24 hours old; a changed main or state requires a new PLAN.
3. After recovery is `verified`, repeat `plan` then `apply` for `autofeed5-phase1-1719` and verify `20261205114850` in the redacted receipt and the staging migration ledger.

Don't run both batches together. The existing staging concurrency group is
shared; maintenance must be serialized. A rerun of an old workflow attempt is
not a new authorization. If APPLY is uncertain, inspect the ledger and catalog
before another action; don't retry it automatically.

These runs reuse the two exact registered candidate commits, independent review
and CI checks, redacted receipts, PostgreSQL TLS target check, rollback rehearsal
and the staging environment. Inputs cannot choose a target, candidate SHA, SQL,
secrets, or manifest. The distinct APPLY keeps an explicit owner decision after
reviewing the actual completed PLAN. There are no production secrets in this
workflow, and its artifacts are not admitted by the production gate.
