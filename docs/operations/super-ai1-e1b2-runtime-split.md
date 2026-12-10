# SUPER-AI1 E.1.B.2.C.5.2.B1 — Trusted Commercial Runtime: split-ledger acceptance

Status: implementation candidate, NOT a hosted migration or release.

- Main prerequisite: #1754 (storage, 20261209195316) and #1755 (protected OPS1 registration), merge 506731956d372b376575154aee5aa2c1972f9298.
- Accepted application source: d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f, original isolated run 48387912260. Pin that exact checkout; do not copy unrelated stack or #1676 into main.
- Official staging PLAN 48574515005, history 492, exact pending version 20261209195316. APPLY and post-install readback are distinct; the local rehearsal does not satisfy those gates.
- Storage SHA-256 5e0951a172c493a1e2456d8dd6821c76ead20fc526195af69b95fd4840eba11e. Reuse all five private tables and stamp routine, not another storage definition.
- The generator removes three exact immutable storage slices from the previously accepted consolidated runtime SQL, fails on missing/duplicate source anchors or ledger drift, and asserts the remaining trusted functions are present. It emits disposable-only SQL and a copy of the exact accepted local harness; no app/runtime changes on this branch.
- CI uses a public standard runner, separately installs exact storage in local PostgreSQL only after the original synthetic fixture guard, checks missing/partial storage denial and rollback, then installs the split runtime and compares table OIDs, definitions, ACL, trigger, history and empty counts. Reuses all accepted reasoning and authority regressions, TypeScript, actual local Auth/PRO, production build and browser signed loopback receipts. No provider request, real recipient, paid model, production migration, hosted secret or deployment.
- The consolidated candidate still contains the original QA-only bridges and legacy replacements: NEVER apply its generated SQL to hosted staging. The next slice must select private operational functions, review dependency source and ACL, remove QA authority, review canonical legacy boundary changes, and use an explicit synthetic admission through the existing protected OPS1 gate. Do not mount external transport or widen scopes.
- Acceptance: SOURCE_PASS, SPLIT_STORAGE_PASS, SPLIT_RUNTIME_PASS, BOUND_PROJECTION_PASS and BOUND_BROWSER_RECEIPT_PASS on the same workflow and exact sources. Any failure means B1 remains open. Production and Niki unaffected.
