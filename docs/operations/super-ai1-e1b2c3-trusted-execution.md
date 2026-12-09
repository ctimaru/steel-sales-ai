# E.1.B.2.C.3 — Commercial performance & trusted execution

Checkpoint 9 Dec 2026. **No operational install, hosted write, provider call or production release.**

## Accepted isolated evidence

- C.2 trusted confirmation: exact 01ace43e6163bcdadf476df96504a059308cae1b, run [48355257570](https://github.com/ctimaru/steel-sales-ai/actions/runs/48355257570), 230/230 regressions and authenticated PostgreSQL confirmation, queue, single-use authorization, synthetic receipt CAS. C.1 accepted runs 48353528411 and 48353618535.
- Performance: exact ec0419f703d16a2b5674f71ea30d19b204b797b3, run [48358037634](https://github.com/ctimaru/steel-sales-ai/actions/runs/48358037634), job 148496579212 PASS. All seven result/ordering parity scenarios, five warmed samples each. Actual Chrome responsive path, scoped readers/add, legal eligibility, legacy/private preservation, last-mile revocation, and 230 regressions passed.
- Trusted boundary: exact 8394b022d98151e9b025899977d8dfa3029e2a9f, run [48358639612](https://github.com/ctimaru/steel-sales-ai/actions/runs/48358639612) PASS. Direct old launch/preflight/mark/retry/reminder bypass denied for scoped/confirmed RFQ; private core ACL closed; private-only legacy flow preserved. Synthetic provider IDs only.
- Envelope: exact 1c19b82d9856c5dc06ab9ed7afc2493927db2f2e, run [48359413274](https://github.com/ctimaru/steel-sales-ai/actions/runs/48359413274), 18/18 and TypeScript PASS. Existing actions now use the shared byte-identical serializer on this branch. Canonical RFQ renderer, one recipient, one-click opt-out, no private target, opaque correlation, exact digest and verified-event matching tested. Does not verify Svix independently; must be invoked only after the existing signature verifier and a committed intent lookup. No new webhook or provider call.

| 1002 synthetic producers | baseline p50 ms | optimized p50 ms |
| --- | ---: | ---: |
| Grouped saved | 1855 | 151 |
| Broad name search | 889 | 184 |
| Grouped recommended | 869 | 192 |
| Specific name | 50 | 188 |
| Exact contact email | 45 | 187 |

All exact responses unchanged. Selective searches regress; refine plan before release, and measure larger representative datasets (e.g. 5k/15k) without hosted cost. This is not a production SLA. Screenshots captured/automated checks pass; no separate manual screenshot review.

## Staging-only picker dependency recovery

Read-only inventory on steel-sales-ai-p0-validation (lwrrrphakpbjhbzljqhn): all five DISTINTA2 routines absent; no matching ledger row at either known historical version; all 19 catalog dependencies present; 0 queued attempts. Production (ecrafjdummcdfycznitx) has all five routines and historical version 20261118093720. Do not replay or repair its history.

Canonical immutable file on main: supabase/migrations/20261118091500_distinta2_supplier_picker.sql, Git blob ae3d59f347bb1e0fc612a98cd468501dcdabd5e8. Inventory: scripts/maintenance/super_ai1_e1b2c3_picker_recovery_inventory.sql, blob d7e5ab6e396e5b8c65669cbccd82adf7d974aee1. Read-only result candidate_for_separate_staging_plan. Five exact function-body/ACL postconditions recorded. No registered batch or official PLAN receipt yet.

Register a separate staging-only adapter following existing sss_ops1_super_ai1_reader_adapter.py and protected dedicated dispatch on main. Pin source/main ancestry, file bytes and actual required CI, do not accept arbitrary SQL or caller-provided migration path. Establish target TLS/identity, exact history and no queued dispatch, reproduce source on disposable DB, rehearse rollback without history modification, issue fresh exact scoped PLAN through OPS1, then distinct authorized APPLY and independent ledger/catalog readback. Do not rerun historical migrations blindly. No production recovery for this dependency.

## Integration gates before operational release

- Consolidate the two C.3 branches against current main and #1676. Keep canonical RFQH3 transport and signed Resend entrypoint; no duplicate send engine.
- Add a private same-transaction material projection + expected fingerprint check before persistent prepare. UI must show exact rendered material, recipients, message and due date before explicit confirmation. No raw capability or private plan sent to browser. Current tested SQL takes a trusted QA digest; shared serializer provides real rendering digest, not yet joined by this DB projection.
- Persist correlation, envelope digest, and provider intent before POST; validate signed event identity against durable intent. Real Svix event IDs are strings, unlike current synthetic result UUID. Add session-independent narrowly authorized webhook CAS for verified provider receipts; reconcile out-of-order/duplicate/conflicting receipts and existing message ledger. Acceptance is not delivery; unknown is not failed. Never automatically retry uncertain/held attempts.
- Resolve terminal hold lifecycle, audit retention/deletion/cancellation, legacy and webhook ACL/entrypoint parity, feature flag rollout, UI/browser with exact snapshot, and final combined CI. No automatic sending, scheduler, admissions, paid AI or new resources.
