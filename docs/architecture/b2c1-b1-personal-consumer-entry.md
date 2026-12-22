# B2C1.B.1 — Personal Identity & Consumer Entry (restricted candidate)

Founder direction: steel-only, product-first, no real pilot companies. Baseline 7a342034fcce984f4ff2cc1d979d3aed843fa4dc.

## Implemented candidate
- /progetti and /en/projects, same IT/EN component, existing brand and design tokens, noindex, no global navigation changes.
- Reuse the Supabase Auth client, signup verification, canonical auth/finish and narrowly extended auth/confirm callback; exact consumer path and trusted preview origin. Do not change B2B signup, invitations, organization selection or entitlement.
- Hard-disabled on Vercel production; preview flag plus exact P0-validation database, Vercel deployment hostname and exact synthetic-email allowlist. Local development only with explicit loopback endpoints. Signup also preserves registrationAllowedFor. No actual environment configuration changed.
- Personal identity derives from verified Auth user, not company membership. Account lifecycle and current legal acceptance fail closed. Explicit database admission required in addition to preview allowlist. No test-account credentials or emails in code.
- Project creation/list contract owner-scoped; no links to organizations, no copied commercial Distinta. Public calculator/Distinta open separately; do not imply personal material rows are saved yet. Project intelligence and canonical material adapter are subsequent work.
- SQL in b2c1-b1-preview-schema.sql is a review candidate outside migrations, not installed. No public admission or commerce.

## Qualification still required
1. Generate a canonical numbered migration using the existing protected SQL process. Review ACL/RLS and dependencies; exercise synthetic user A/B, dual-context user, revoked admission, unverified/anonymous, legal stale, lifecycle suspended, spoofed owner, direct REST, title bounds; test without service-role customer simulation. Verify account closure/export treatment and explicit consumer terms before public release.
2. Stage through authorized OPS1; no production installation. Configure exact QA allowlist and preview origin only after authorization; use isolated email capture/synthetic verified users. Test confirmation both same and other browser against actual hosted email template, redirect allowlist, expired verification, resend, session and logout.
3. Run existing CI plus authenticated browser QA 320/390/768/1440, IT/EN, keyboard, error/empty states, professional regression. Do not label source/test fixtures hosted acceptance.
4. Bind canonical calculator and Distinta materials to personal project scope in a subsequent bounded slice; no shared RFQ snapshot RPC because it assigns the default organization.
5. No public feature flag, payments, real RFQs, merchant admission, external outreach or paid AI. No real traction from fixtures. Rollback: leave preview flag off; revert code if needed, separately revoke test admissions and clean isolated fixtures.
