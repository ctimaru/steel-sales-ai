# SUPER-AI1 D1.B.1 — offline hosted release preparation

Status on 9 December 2026: local integrated acceptance 15/15 on #1750
head 4fd8dc3d8de1434bd45aadecc535cb972a1eac29; hosted acceptance BLOCKED.
This separate preparation branch does not modify the accepted application PR,
active OPS1 registry, SQL, workflows, runtime flags, deployment settings or
credentials. The branch does not begin with preview- and is not main; the
existing apps/web/vercel.json disables automatic Git deployments for it.
No hosted runner or deployment is authorized by this package.

## Offline preflight

```sh
python3 -m unittest discover -s scripts/maintenance -p test_super_ai1_d1b_preflight.py -v
python3 scripts/maintenance/super_ai1_d1b_preflight.py < redacted-inventory.json
```

Input shape: see sample() in the tests. Collect actual PR/CI and immutable
source blob identities through authenticated GitHub APIs on the same head,
visual artifact digest and head, and the intended isolated project and exact
deployment via trusted provider metadata. Normalize a proven non-production
Preview target to preview; do not infer protection or binding from an alias.
Never feed secrets, tokens, database URIs or passwords into this utility.
A fixture resembling the actual inventory passed eight local unittest cases.
The script pins the 15 accepted workflow run identities, 12 reference source
blobs, and accepted screenshot artifact. It is not a full migration manifest.
No live provider requests, owner dispatch, state change, APPLY or deployment
are performed. Its output always has execution_authorized=false. The isolated
target is deliberately unregistered. A later target-specific code review and
independent authenticated live verification are mandatory; copying a JSON
fixture, filling fields or passing tests is not authorization.

## Current decision gate

Account inventory: one Supabase organization on Free, two active projects
(production and shared validation), one unrelated inactive project, no
validation branch, and zero Vercel deployments for the accepted SHA. The old
protected Preview is not an acceptance target. No use of production, shared
validation, inactive project, inherited credentials or active crawler schedules
for artificial entitlement grants. Free allows two active projects; branching
requires Pro; prior account quote was USD 0.01344/hour Micro compute alone.
Confirm the complete infrastructure bill and separate resource authorization
before changing plans, creating or retiring anything. No paid AI.

## Target-specific implementation after approval

1. Bind the actual fresh isolated Supabase ref, owner, region and deadline in a
   separately reviewed target registry; reconcile full historical schema/ledger
   and dependency manifest against the disposable CI recipe. The two CI
   baselines are evidence, not a remote migration plan. Verify empty real data,
   expected legal/entitlement immutability, ACL/RLS and all canonical readers,
   then disable only isolated schedules through supported pg_cron functions.
2. Use the existing protected owner-dispatch pattern in
   super_ai1_hosted_identity.py and OPS1 receipt design, with dedicated
   environment secrets and TLS verify-full. Separate PLAN and authorized APPLY.
   Do not extend existing staging/production targets or local-only harness
   guards. Add the exact approved isolated target only after review, then
   repeat all required CI on the new application head. No broad host allowlist.
3. Reuse genuine GoTrue creation, canonical tenant/legal seed and synthetic
   evidence contracts; 5 users, 4 organizations, scoped IT/EU, Free, expired,
   viewer, wrong tenant/module/country and same-session revocation. No real data,
   raw JWT generation, fabricated source rights, privilege escalation or
   deleting immutable ledger records. Keep model/PDF/dispatch providers off.
4. Configure branch-specific Preview-only binding and exact actor pairs after
   target proof. Deploy one authorized protected Preview of the newly verified
   head; verify deployment ID, SHA, database/key binding, protection and auth.
   Never add a public alias or broaden SSO bypass. Reuse existing normal browser
   flow and 1440/768/390/320 captures, evidence and Distinta checks, no writes,
   no RFQ dispatch and no provider calls.
5. Collect redacted exact-head receipts and synthetic-only screenshots; compare
   shared staging aggregates before/after. Revoke test sessions and grants,
   remove only exact Preview-only config and retire only the specifically
   authorized disposable resource after evidence retention. Do not delete
   shared resources, merge a DB branch, pause active projects or enable AI.

Do not close D1.B on offline checks. The independent blockers are the missing
isolated target and exact protected Preview, plus the required protected owner
runner adaptation/approval. Preserve the known good application head.
