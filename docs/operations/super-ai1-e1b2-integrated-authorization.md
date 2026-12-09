# E.1.B.2.A — integrated authorization rehearsal (candidate, not release)

Both prerequisite runs passed: core 48344667348 on 478d750, private preview
48343097952 on 621f86e. This branch preserves #1750. Reconciles the exact
single preview correction. The test-only source generator pins 5 Git blobs,
checks installed function body digests and ACLs before replacements, and
generates the isolated SQL candidate for the existing grouped picker,
search, canonical add and launch transaction. Refactors owner/tenant check
into one private invoker helper; per-company decision uses proven producer,
scope and reviewed corporate email rule, excluding actively platform-linked
companies for this first slice. Filters recent Network identities, requires
explicit exact company/contact/email on add, derives canonical name, locks
draft during add, guards direct scoped Network table inserts and rechecks
persisted recipient before queue creation. Existing legacy and manual/private
paths remain. No migration or remote execution.

Required: independent generator syntax/source verification, real Auth test
with actual canonical RPCs (including direct insert denial, legacy/private,
stale contact, revocation and opt-out before queue), reconcile scoped UI
metadata vs legacy, then browser/recent/saved/pinned and performance checks.
No paid provider, new fixed cost, production merge, deployment or installation.
Retry/reminder/provider boundaries and postqueue revocation still require
review before any release. A positive eligibility test is not permission
to send a real message. No workflow enabled by this initial commit.

## First integrated free execution

Added dedicated branch-only CI, source generation before DB setup and real
RPC acceptance harness, preserving source and ACL checks. Existing 5 Auth
users and synthetic IT/RO producers; saved candidates test grouped visibility.
Actual explicit scoped add plus synthetic manual and legacy regression path.
Negative launch calls deliberately carry an empty dispatch array, requiring
exact eligibility SQLSTATE before validation; they cannot create a queue.
The current UI distinguishes effective scope from full legacy access,
prevents new scoped pinned precheck and provides a revalidation error.
This remains a rehearsal, not a migration or runtime release. Browser,
recent and pinned acceptance, actual deployment and provider/retry/reminder
checks remain open. No hosted resources or paid services.
