# SUPER-AI1 parallel checkpoint B.2.A.3 / C.1

Founder approved both workstreams on 2026-12-08. No paid inference or
additional spending, no Network crawler edits, no actual OPS1 execution.

## B.2.A.3 — proposed adapter and readback
The exact pinned staging-only migration 20261208141703 and generation receipt
are reused unchanged. The new catalog probe was executed on actual P0 staging:
12 recovery tables absent, 23 routines absent, sequence absent, no selected
base column or authorization-helper drift, private schema usage available.
Staging ledger 489, recovery version absent. No private industrial row contents
read. The adapter verifies exact file SHA256/Git blob, closed single pending
file, staging anchors/no legacy overlap, before/after catalog states (table
shape counts/ACL/RLS/owner, routine fingerprints/ACL, sequence), exact history
delta and empty new private stores. It is not the full table-definition
fingerprint or an authenticated hosted acceptance. Dedicated isolated PostgreSQL
workflow exercises real metadata before/after and rollback, with synthetic
ledger receipt only. No authorization function was changed.

The shared OPS1 runner and registration files still overlap open #1715.
This branch deliberately does not fork or change authorization. Handoff:
register BATCH and exact accepted release SHA, pinned PATH/BLOB, all required
workflow IDs/definition blobs under protected main; add adapter calls before
PLAN and immediately before APPLY, use actual same-session read-only probes
and existing TLS/project binding, rollback rehearsal and one-file selective
CLI workflow; verify catalog and empty states after APPLY, exact history
and receipt. Existing owner event checks and maintenance concurrency
must remain mandatory. No registration/dispatch from this isolated module.
New provider ingestion, writer reconciliation and real Auth remain separate.

## C.1 — Catalog Learning Engine / fact normalization
Reuse the current producer catalog index and B.1 JointEvidence contract.
Canonical Network PDF rows explicitly lack grade/thickness linkage; do not
infer a thickness from weight columns or combine separate claims. Source
input is one trusted, current document revision (official URL, digest, date,
company), authorized directory IDs, separate active grant for fact derivation
bound to that specific catalog/company/URL/document digest, and explicit
row-cell observations with page/row/digest. Link-only is not an ingestion or
training license. Preserve original link-only source disclosure. No downloads,
OCR, actual file hashes verified from bytes, LLM or raw text storage in C.1.

Normalize EN10219/10210 single grade and CHS/SHS/RHS dimensions in mm; reject
ambiguous/invalid geometries, no grade equivalence. Incomplete facts remain
partial; exact proposal stays awaiting review until a separate authoritative
review record binds normalized fact fingerprint, current document, grant,
reviewer and time. Owner removal withholds the fact; conflict becomes a
conflicting evidence row for B.1. Same-ID replay dedup; inconsistent locator
or row ID blocked. No cross-tenant/company, raw text, private notes, stock,
manufacturer confirmation or model training. All current test inputs synthetic.
The input review/grant flags are not themselves an access control system:
C.2 must implement trusted document/version/permission and reviewer readers
and a governed lifecycle before exposing evidence in the live app.

Next C.2: inspect actual catalog/producer row structures with Niki, define
rights registry and source version workflow, integrate authorized extraction
for a small explicitly permitted catalog set, independently review row
provenance and benchmark against manually verified facts. No acquisition
queue or duplicate data store without coordination.
