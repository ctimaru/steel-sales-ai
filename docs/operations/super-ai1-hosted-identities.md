# SUPER-AI1.B.2.A.6.3.A — Protected synthetic identity provisioning

Use the existing SR2B pattern (official GoTrue administrative API, ordinary
password sessions, scoped staging seed and cleanup) without invoking or weakening
the older empty-directory SR2B workflow. This new sibling workflow is a
staging-only acceptance utility; it is not an application or production feature.

## Observed prerequisites, 9 December 2026

Integrated Preview dpl_BJbJWBBxHjXxDn6vW5VWWBtRVnbh READY at ced884b81c968195aa0b48d45fab9ed3a6a5a5ae;
14/14 workflows passed. Staging project lwrrrphakpbjhbzljqhn had 491 migration
versions, seven existing Auth accounts, zero reserved QA users and organizations,
empty industrial claims/links, installed inert ledger (no trial/attempt).
Never require this directory to be empty; never reuse, reset, grant or delete
any of those seven accounts. The count is a readback, not a hardcoded prerequisite.

## Protected workflow

After protected main merge and exact-head CI, actual owner (ctimaru) invokes
super-ai1-hosted-identities.yml on main. Mode preflight is read-only and tests
the existing staging credential references (not their presence in GitHub settings):
STAGING_READY1_DB_URL / CA PEM, STAGING_READY2B_AUTH_SECRET_KEY, and
STAGING_SUPABASE_PUBLISHABLE_KEY. Presence and authorization are not assumed.
No retrieval or copying of secret values between services. The job reuses
OPS1 verify-full target guard and shared staging concurrency. Admin operations
are server-side; ordinary checks use genuine password sessions and the
publishable key, not admin impersonation or synthesized JWTs.

Mode accept repeats all preflight gates before any write, then creates four
run-specific reserved .test Auth identities, three reserved organizations and
four memberships (IT admin, EU admin, Free admin, viewer in IT organization).
Names designate future scope; **all four remain Free**. No terms acknowledgements,
PRO entitlements, platform privileges, industrial rows, RFQ/Distinta persistence,
mail, AI spend, preview flags or application configuration are modified.

The runner tests actual getUser, exact single active membership and role, own
organization read, lifecycle and unaccepted legal state, free access contract,
foreign tenant RPC and row denial, Italy and Romania producer-directory denial.
It then signs out only test sessions, deletes only verified run-specific
organization/membership records and exact Auth IDs through GoTrue, and compares
the full original identity/organization/membership snapshots and the installed
inert cost-ledger baseline. Counts and fixed reason categories only; no tokens,
passwords, user identifiers, email, raw DB/API errors or credentials in logs or
artifacts. No deletion of arbitrary prior reserved fixtures. Interrupted or
uncertain runs are blocked; inspect the exact reserved run namespace before
retry. Process loss can leave fixtures, which must be reconciled explicitly;
the next run refuses any occupied reserved namespace. No guarantee of cleanup
on hard runner termination. Local CI exercises a pre-existing nonreserved
sentinel and a collision on genuine disposable GoTrue/Postgres; hosted
preflight/acceptance is distinct.

Next: after an actual accepted hosted identity receipt, prepare the explicit
synthetic PRO/territory and legal-state lifecycle, test source-backed synthetic
reader cases and authenticated Preview with exact actors. Do not equate Free
denial with positive PRO, browser acceptance, or model evaluation. No paid
inference or permanent pilot credential without separate authorization.
