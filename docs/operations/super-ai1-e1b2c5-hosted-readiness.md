# E.1.B.2.C.5 — Hosted readiness and protected provider acceptance

## Accepted maintenance and current hosted facts

- #1753 merged on protected main at a07e936c7e131bb484ab8adbd1d8fbd794edd0d3, exact approved candidate fbd01ae715a750f6e77f303507e7ea83bb5273b1. Eight PR workflows completed success, including picker local restore/rollback (run 48376513004; job 148562599858).
- Staging-only batch super-ai1-picker-recovery-1428 is registered on main. Actual staging read-only check after merge: picker functions 0/5, canonical/historical ledger rows absent, zero queued dispatches/messages.
- All three commercial-1676 migration versions are present in staging: 20261202124930, 20261202130838, 20261204100919. Assisted intent ledger exists. Assisted transport secret NOT configured, active admissions 0, assisted intents/receipts 0; existing webhook DB secret configured (presence only, no values inspected). SUPER-AI1 private trusted claim and intent ledgers absent. No hosted writes.

## Official recovery — existing protected owner workflow

Open https://github.com/ctimaru/steel-sales-ai/actions/workflows/sss-ops1-super-ai1-staging.yml. As the actual owner, dispatch main, operation=plan, batch=super-ai1-picker-recovery-1428, leave plan_run_id blank. Read the resulting redacted receipt and verify exact main/batch/staging/manifest/pending version. Only a separate owner APPLY with that plan_run_id is valid. Check main/catalog/history unchanged and independently read back the five expected definitions/ACLs and ledger after APPLY. Never replay the production historical version. No comment-based fallback.

## Reconciled application candidate

- Branch feat/super-ai1-e1b2-hosted-compatibility. Commit ef4d0b85b44c05b33b1401d0c30c312bcbd29858 incorporates exact #1676 head, C4 and current main. 51 of 53 commercial paths incorporated without conflicts; 2 (RFQ campaign page and Resend route) explicitly reconciled. #1676 itself unchanged and remains separate.
- Lifecycle candidate ae491bfe427cde9e1f3dee9a68c32a9331601f5e: seven provider outcomes, exact verified correlation, independent terminal outcome reduction, no late downgrade, duplicate/conflict handling, canonical status ledger, immutable address for suppression, legacy downgrade guard. Run 48378843883 is the new combined disposable acceptance, not hosted acceptance.
- Protected transport candidate 71e817cb6a2a477131928874881bf1921560caa7 on feat/super-ai1-e1b2-protected-provider: exact immutable envelope, one durable reservation and one post authorization, fixed endpoint, no redirects, 8-second bound, no automatic retry. Dedicated staging-test key and explicit preview mode; only documented Resend test recipients. Not connected to live UI or a hosted store. Unit CI uses loopback only.

## Gates for actual provider acceptance

1. Close exact-head combined CI, including negotiation regression and signature/lifecycle cases. Do not copy disposable QA bridges into a hosted migration. Resolve any exact source/ACL drift without loosening checks.
2. Generate a narrowly scoped, reviewed staging-only package for the accepted trusted SQL. Register through OPS1; PLAN, independent authorization, APPLY, readback. Separate deployment and database gates. Keep flags off.
3. Establish actual authenticated synthetic organization/buyer and synthetic supplier records in the authorized staging environment. Separate server-only admission for the specific synthetic RFQ/tenant, expiry, test purpose and maximum four first-invite attempts. Do not change real tenants, broad entitlements, live supplier contact addresses or production admissions. Require canonical scope/recipient/terms and session revalidation immediately before POST.
4. Implement a narrowly authorized hosted store for project/prepare/confirm/reserve/post/ack and the signature-verified receipt writer. No QA secret bridges or broad service-role impersonation. Bind exact render digest, idempotency, recipient, time and correlation to the durable plan. A lost HTTP acknowledgement remains uncertain; do not resend.
5. Use existing protected staging preview, isolated Resend sending credential, test webhook signature/DB credentials and dedicated sender. Verify target project lwrrrphakpbjhbzljqhn and no production endpoint/key use. Do not expose secrets in code, logs, PRs or chat. Only use documented addresses delivered, bounced, complained and suppressed at resend.dev (label per attempt if necessary). Source: https://resend.com/docs/dashboard/emails/send-test-emails. Test mail counts against sending quota; obtain explicit quota/credential authorization before making external test requests.
6. Render a synthetic RFQ only; explicit review in real staging session, exact canonical bytes and one attempt per approved test address. No user/real supplier information. Reconcile actual signed events via the staging webhook; distinguish acceptance from delivery, preserve ordering and suppressions, test replay and timeout, verify tenant/ledger readback and UI at desktop/mobile. Capture only redacted metadata. No automatic retry, real commercial message, paid AI or new resources.
7. Close pilot: revoke temporary admission and test credential when authorized, disable pilot flag, reconcile held outcomes, preserve approved audit/retention evidence. No automatic production promotion.

## Release boundaries

The only completed merge in this step is the maintenance PR #1753. No trusted operational migration, actual provider request, hosted admission, or deliberate application deployment was executed. Current provider code is a candidate with separate tests; it is not operational authority.
