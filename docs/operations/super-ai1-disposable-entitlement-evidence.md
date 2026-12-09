# SUPER-AI1.B.2.A.6.3.C — Governed synthetic entitlement and evidence acceptance

## Boundary decision, 9 December 2026

Hosted identity acceptance #48305635330 passed four real GoTrue sessions, 16
denials and exact cleanup, preserving seven staging users. Main 30b4bbd has the
protected identity runner. #1750 candidate synchronized via branch-only #1752;
no overlap with its existing application files. The previously deployed
protected Preview is ced884b; it is not acceptance of this new exact head.

Live catalog inspection shows organization_product_entitlement_events is
append-only (UPDATE/DELETE trigger raises 55000), and its organization foreign
key is ON DELETE RESTRICT. Legal compliance evidence is immutable. Shared
producer readers expose published evidence based on tenant/module/country;
a synthetic published producer is not tenant-private. Do not circumvent these
controls by disabling triggers, minting JWTs, reusing real organizations,
or inserting then deleting test grants/evidence in shared staging.

Therefore the positive PRO/evidence/browser gate runs on an entirely
disposable Supabase instance inside PR CI, not shared hosted staging.
It uses the same canonical application/RPC code, actual GoTrue sessions, real
PostgREST and Next server actions; never an admin-key browser or mock server.
No hosted credentials are available. Exact local target only. The existing
DEMOTEST23 local synthetic user and legal-state fixtures are reused. All
immutable test audit records are destroyed with the disposable instance, not
removed by bypassing an audit trigger. Local historical public seed producers
are suspended solely in the disposable DB before adding two synthetic sources;
local schedules are disabled. The original source documents are authored QA
fixtures; .test links are not external evidence or a claim of real rights.
Production/staging databases, crawlers, feature flags and paid AI untouched.

## Acceptance matrix

- Buyer admin: temporary producers Italy grant; IT directory/filter and
  four link-only atomic observations plus catalogue link; RO and other modules denied.
- EU admin: temporary Europe grant includes IT; RO D5.D canonical operator
  source/role/product linkage and four atomic observations. Verify wrong-country
  IDs cannot appear in the response.
- Free, expired grant, wrong tenant/module: canonical SQLSTATE 42501.
- Viewer: same organization's authorized reader is read-only; writable
  Distinta route must redirect to RFQ Hub.
- Authenticated actual Next composer at 1440/390: two canonical articles,
  600 m, chat-led country lookup, source links, candidate evidence only
  (zero exact coverage; no stock or manufacturer confirmation), one editor,
  no overflow, no automatic modification or RFQ creation/sending.
- Append-only revoke IT grant, recheck with same real session, then fresh
  authenticated browser must be denied. Respect existing 10s search cooldown.
- Commercial database counts unchanged. No model or provider keys or calls.
  Screenshot artifact contains only synthetic data and no login state.

## Release gate

A green CI is actual local end-to-end, NOT the hosted Preview pilot or a
positive hosted PRO acceptance. A separate hosted isolated acceptance
environment or an expressly governed retention policy for immutable synthetic
audit records is needed before committing test grants to remote storage.
The shared staging system stays unchanged, with the existing identity runner
available. Hosted Preview protected browser credentials/actor lifecycle and
paid model pilot remain separate gates. Do not promote the application
or activate flags on account of this test alone.
