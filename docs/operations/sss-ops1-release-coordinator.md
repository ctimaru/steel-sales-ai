# OPS1.F.3.A — Central release coordination (read-only admission)

Reuse the existing OPS1 autonomous SCOPES registry and the existing SSS Workforce Mission Control. Do not duplicate migration definitions or create an independent authority.

The coordinator reads protected main, registered permit branches, exact single-file scope, source-bound permit validity, CI, branch drift, and active main maintenance workflows. It ranks qualified permits by creation time then PR number. Successful prior runs are classified **verified_by_runner** only when the exact first-attempt push and preflight/PLAN/APPLY jobs are green. Any ambiguous, missing or failed prior run blocks a recommendation until reconciliation with the staging ledger and catalog. It never retries a migration.

Run `python3 scripts/maintenance/sss_ops1_release_coordinator.py` with an existing read-only GitHub token. The result is a momentary snapshot, never a merge authorization. Immediately before an already authorized merge, obtain a fresh snapshot, confirm the expected head and main, and reconcile independent readback for the preceding release. The existing protected merge and OPS1 admission checks remain authoritative. Do not advance main while a release is active. Continue development and CI on separate branches.

This first candidate does not grant GitHub write permissions, change environment protection, add a schedule, merge, alter Notion, deploy, write SQL, or execute a user-supplied command. CI runs only on changes to this candidate and performs offline tests plus a read-only live observation using GitHub's built-in token. No new services or budget. Unknown/incomplete API results fail closed. No check-run or ruleset change is made.

Limits: the snapshot cannot enforce a global lock on unrelated GitHub writers or guarantee an atomic compare-and-merge of base SHA. Existing runner main/receipt and shared staging mutex remain the hard installation guards. F.3.B must qualify the unified admission consumer and any repository-wide enforcement separately; do not confuse Notion status or this advisory with a distributed lease. Current allowlist is B2C1 and TCI.E.1 only; new exact adapters will extend it.
