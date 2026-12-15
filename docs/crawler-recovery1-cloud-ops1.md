# Cloud Recovery OPS1 admission
Source #1833 exact 18badffc3d42284b8ff55f3e61e3c7d6f6c3fda3; only 20261215103801_crawler_recovery1_cloud_reader.sql.
No execution until #1833 is merged unchanged and this registration passes protected CI and merges.
Use existing owner-comment workflow on the **merged** #1833, with exact source SHA.
Staging PLAN then receipt-bound APPLY; staging must report history_unavailable/0, not recreate historical ledgers.
Production requires the same verified staging receipt, then production PLAN and receipt-bound APPLY.
Keep main stable for all receipts. Do not retry an uncertain APPLY.
The installed-state readback uses a transaction-local service role/claims fixture and returns counts only; it is not a hosted HTTP/JWT or site crawl acceptance.
After production verification, the owner can invoke the existing AUTO2 workflow in recovery-preview mode once from main.
No new schedule or database credentials; no direct remote SQL installation or new permissions to browser roles.

## Receipt reconciliation after unrelated main merge

15 December 2026: original staging PLAN 49525619111, APPLY 49527534846
success and migration installed once. Original production PLAN 49527835280
success but main changed via #1832 before APPLY. Do not reuse stale PLAN or
reinstall staging. The owner-only comment on closed #1833:
`SSS_OPS1_READBACK staging crawler-cloud-reader-1833 18badffc3d42284b8ff55f3e61e3c7d6f6c3fda3`
reconciles the exact original staging APPLY as provenance and reads the actual
installed catalog, grants, historical exclusion hold and ledger twice, using
the current protected main revision and staging-only credential. All database
queries use the existing read-only transaction helper. No DDL, CLI push or
mutation. Receipt is current-main, `installed_verified`, `apply_authorized:false`;
contains only hashes and version metadata. Use its run ID as staging evidence
for a fresh production PLAN, then exact-manifest production APPLY. Both still
require identical current tooling, unexpired receipts, original source CI,
normal environment authorization, unchanged target state and rollback rehearsal.
A new main change requires a new readback/PLAN, not a bypass. No other batch
receipt rule changed. The original verified APPLY artifact must remain available
and within the existing receipt freshness window for reconciliation.
