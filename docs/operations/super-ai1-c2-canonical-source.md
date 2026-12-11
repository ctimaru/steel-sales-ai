# SUPER-AI1.C.2 — Canonical catalog source adapter (private)
Refs #1737, #1733. Founder approved development. Prior head 7f434d8: five of
five exact-head gates successful. Main 955d31e, including independent AUTOFEED5 changes. #1715 remains open with
shared OPS1 runner and workflow edits; do not overwrite or bypass them.

Read-only production inventory: 204 official link-only entries, 77 distinct
companies, 196 PDFs, 8 official pages; zero canonical grants, submissions,
CSV verifications and PDF candidates. All six canonical document relations
are absent in P0 staging, including links. B.2.A.3 recovery restores links
but not the private licensed-source lifecycle. B.2.A.4 remains separate.

Reuse canonical grant primary key catalog_id (not the link-index ID),
submission, company proof/active admin, current exact source match, and
existing row/verification relations. No new registry, rights or writer.
The read-only parameterized SQL query returns one exact catalog/company
snapshot for an authorized maintenance actor only. No UI, public RPC, PRO
customer read, privilege escalation, source acquisition or network calls.
The existing verified company issuer establishes a source-byte hash match;
the adapter verifies the canonical metadata, not the underlying bytes again.
Only the issuer-verified owner-submission route is supported. Signed licenses
without that matching submission remain out of scope until separately
reconciled. SQL aggregate inventory uses the same eligibility predicate.

The TypeScript adapter feeds canonical pending PDF observations through C.1
using actual line digest, page, line and grant ID. No artificial approval or
reviewer. Verified CSV rows retain their private canonical verification and
locator, but lack a source-row digest and are never silently converted into
C.1 reviews or B.1 JointEvidence. Both remain private: publication and
moderation integration must be governed separately. Reject mismatched scope,
rights, revisions, geometry, future/stale records and oversized batches.
No training permission, manufacturer/stock claim, raw text, customer data or
license reference exported. A stored source match is not a fresh download.
The snapshot is only a point-in-time maintenance read; future consumers must
revalidate rights immediately before publication/use and use true auth.

Canary: one real producer-approved catalog, verified rights and current
source match, through the existing submission/issuer pipeline; no synthetic
license in hosted DB, no download before verified authority. First eligible
catalog count currently zero. No paid LLM or deployment. The exact aggregate query was also run read-only in production (204 links, 77 companies, 0 eligible). A synthetic nonexistent catalog/company request returned ineligible; no real private document content was retrieved. Dedicated CI uses a disposable schema fixture, not the full hosted canonical writer migrations, and checks PDF/CSV and denied snapshots through the TypeScript adapter. Reconcile staging
canonical writer dependencies in coordination with Niki after reader recovery.
