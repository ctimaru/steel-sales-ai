# B6 — Integrated release candidate (2026-12-05)

One candidate #1717. Parent de78375e3d1998e55bbf1a19cfe9495247d7ff99; exact accepted #1711 c2563f1c729b30431a1c579cd68367bb8930503e (20 blobs) and #1713 c055fd9099fed8e4c776f79a196e4b934250b726 (6 blobs) included with both ancestries preserved in merge 15a09e14dd5b8b7633ed49641785dddb1582cfbe. Main 7c0cafca9fd1c60c90a54c2994d93e7d1e8fb456. No path overlap between the three candidates or the 129 changed paths in main since their common base. #1716 already included by ancestry. Do not close parents or the historical five PRs until accepted consolidated release and evidence reconciliation. No edits to concurrent #1715 staging infrastructure.

## Exact migration set
Six Identity migrations, all currently absent on both hosted targets:
- 20261204155137_company_identity_b1_crosswalk.sql
- 20261204160651_company_identity_b23_owner_corrections.sql
- 20261204161844_company_identity_b4_evidence.sql
- 20261204163748_company_identity_b4b_shared_budget.sql
- 20261204165530_company_identity_b5a_governed_update.sql
- 20261205105950_company_identity_b5b_claim_refresh.sql (CLI-generated from successful 47512140071, SHA256 0b898685e68da953403bad14857c5abff983cac464165414b32be8373e3193e7).
The shared European G2B1 migration 20261204152647 is present in staging and absent in production. Preserve its original bytes. B5B exact accepted blob included. Require #780 mapping and protected selective OPS1 PLAN for exact targets and hashes; no db push, repair, live DDL or release here. Do not treat this list as approval for hosted apply.

## Acceptance
Separate prior exact-head success from consolidated head. B5B dedicated 47512140071 PASS, B5A restore, both table fences, 18 adviser and 7 refresh reader mocks, B23 and P0 PASS. #1711 old-head 4/4 gates; #1713 old-head 3/3. No independent review recorded yet. New signed B6 PostgREST extension reuses existing real local GoTrue fixture and exercises registration-bridge correction, tenant/viewer/anon/service/spoofed/revoked access, concurrent refresh request idempotency, withdrawal/stale status, zero canonical writes or dispatch. New Chrome test reuses actual approved managed-company fixture and real signed login, follows #1711 owner CTA to workspace, creates a correction, requests verification and withdraws, checks history, current canonical row and no dispatch at 1440/390/320. These are isolated synthetic tests, not actual claim approval or source calls in production. Existing B1, B23, B4/B4B, B5A/B5B, P0, UI and responsive gates remain. Review actual screenshots, exact head gates, advisor findings and any current main/competing PR changes before promoting. No separate deploy.

## Live scope and stop conditions
B5A uses corroborated fresh AUTO3 evidence only for explicit single IT legal-name change with same valid VAT; B5B directly registered company observations remain non-applying, not AUTO3 or B4 assessments. Owner request is not a dispatched verification. No autonomous application, paid AI, active external runner, or new delegated policy. Direct source anchor review (owner-editable official website is not itself proof of control), protected OPS1 session binding and readback remain separate prerequisites. Production readback before prior B5B: 4 verified Italian claim/link pairs, 1 valid VAT, 0 registered HTTPS sites, 0 AUTO3 receipts; no current eligible direct-refresh profile. Prior actual deployment on main 7c0cafca 2026-12-04 READY. No merge, hosted apply, production mutation or deployment authorized by this acceptance-only candidate.
