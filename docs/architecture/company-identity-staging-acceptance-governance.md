# Company Identity Engine — Single Founder staging acceptance

Decision: founder approved this explicit governance alternative on 2026-12-05.
Status: candidate until this PR is accepted and merged through the normal protected process.

## Scope and risk

Only the two existing Identity staging batches may use single-founder acceptance.
Independent review remains the default. This alternative deliberately replaces
the second-person approval for these exact batches with documented owner risk
acceptance; it is not an independent review. No repository protection settings,
production permissions, CI requirements, migration bytes, database secrets,
scheduler, or AI activation are changed. All existing TLS, catalog, ledger,
rollback rehearsal, owner-event, PLAN/APPLY, receipt and environment fences remain.

- Recovery #1720, head `3c11a1973528e8a44fa9c516ef1b246f5ef2c6b0`: 2/2 gates passed.
- Identity #1717, head `ec7c6a4123c4bb43d217748a565fba50a9c84d58`: 8/8 gates passed.
- OPS1 #1723 merged at `2d22d38e2f2bcdff8a70f54873501f6dbc1441f8`: actual
  disposable CLI acceptance [47529567142](https://github.com/ctimaru/steel-sales-ai/actions/runs/47529567142)
  passed for 1 recovery + 6 engine migrations.
- Source PRs must remain open and exact-head until actual staging acceptance.
  Preserve concurrent #1715. No direct SQL or bypass of a failed gate.

## Authenticated procedure after the governance merge

1. Obtain the actual protected main tooling SHA. The founder personally posts a
   fresh, separate, exact acceptance comment on the relevant open PR (not a
   review submission). Format:
   ```
   SSS_OPS1_ACCEPT staging <registered-batch> <exact-source-sha> <current-main-sha> SINGLE_FOUNDER_NO_INDEPENDENT_REVIEW
   ```
   This is an auditable risk acknowledgement only; it does not trigger a write.
   Copy the numeric comment ID from the permalink. Do not edit the comment.
2. On the same PR, the founder creates a distinct new owner command:
   ```
   SSS_OPS1_PLAN staging <registered-batch> <exact-source-sha> OWNER_ACCEPT <comment-id>
   ```
   The runner verifies ownership, exact PR, exact head and tooling SHA, live
   unedited comment, age (maximum 24 hours), chronological order, no unresolved
   review threads or active changes-requested reviews, and all exact CI gates.
   The original protected owner-event checks still apply.
3. After the genuine successful PLAN, read the actual run ID and manifest
   from its receipt. The founder creates:
   ```
   SSS_OPS1_APPLY staging <registered-batch> <exact-source-sha> <plan-run-id> <manifest> OWNER_ACCEPT <same-comment-id>
   ```
   The acceptance method and ID are part of the receipt and manifest; switching
   modes or comments requires a new PLAN. Every live recheck must succeed.
   The acceptance expires after 24 hours, and a change of main requires new
   acceptance and PLAN. Never invent IDs or submit privileged owner commands
   on the founder's behalf. If the receipt, catalog or ledger drifts, stop.
4. Verify Recovery before accepting and planning the Engine. Verify exact
   installed ledger versions and security after APPLY, then complete hosted
   product acceptance. Production is out of scope for this governance path.

Independent review continues to work with the original command syntax.
Outstanding review findings cannot be bypassed by choosing the owner mode.

This decision records a release governance trade-off for a single-founder
repository, not a general permission to remove security gates. Future releases
or production require their own separately reviewed and approved scope.
