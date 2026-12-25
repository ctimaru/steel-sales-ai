# COMM-ARCHIVE1: reversible operational archive

The migration adds an empty, workspace-scoped index. It does not activate an
archive, modify historical records, change underlying statuses or remove audit.
The archive is not a deletion or a public Network change.

## Protected operation

1. Reconcile the current main and mandatory migration checks. Installation and
   archival activation are separate protected operations.
2. Build the immutable list of exact keys by workspace and canonical customer
   ID. Include bound requests, offers, orders, line items, contacts, conversations,
   messages and exact attributable operational observations. Do not select by
   subject, free-text mentions or name. Report ambiguous and shared material as
   out of scope until provenance is proved. Check for cross-workspace and purchase
   links; never treat those links as blanket consent to archive.
3. Verify with a least-privilege authenticated fixture: active Sales lists,
   dashboard counters, client selector, fresh intake with an archived ID,
   Explorer and detail links. An unrelated customer and a different workspace
   must be unaffected. Restrictive policies apply before SQL counts and paging.
4. Save an exact approved key manifest and separate recovery record. In the
   protected production transaction, lock and recheck the selected records and
   related keys, then insert only the exact manifest under its archive group.
   Abort on drift, shared links or conflicting groups. Record actual affected
   counts, check authentication and workspace scope, and verify that the
   original records and statuses are intact.
5. The archive index covers the ordinary authenticated reads. It is not a
   redaction boundary for privileged maintenance, cached external data, or
   pre-existing privileged materialization. Check each privileged reader used
   by the application separately. Historical knowledge indexing and restoration
   are separate. Do not disclose indexed contents when doing this verification.

## Restore

A protected operator uses the preserved archive group and workspace to remove
only that group's index entries, after checking the exact index manifest. Recheck
original visibility, business statuses, audit counts, and the unaffected control
workspace. Do not restore legacy knowledge sources automatically.
