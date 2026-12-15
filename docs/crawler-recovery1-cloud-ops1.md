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
