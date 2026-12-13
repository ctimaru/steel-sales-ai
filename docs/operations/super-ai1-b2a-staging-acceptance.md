# SUPER-AI1.B.2.A — Staging readiness and authenticated acceptance

Refs #1732, #1733. Founder-approved staging acceptance, 2026-12-08.
Baseline main 7e32213ad0cfd0d1801f76fcfb7f0afd6be5ed0b (#1734). Prior B.2
615183da81166da3f0d800056689b5141562f9d4 passed P0 run 48072297756.
No changes to OPS1 registry, protected owner events, production, schema, crawlers,
entitlements, deployment or AI provider. This package is not APPLY authority.

## Observed read-only inventory

Run scripts/maintenance/super_ai1_b2a_inventory.sql via the authorized catalog
reader. The exact query was executed against both connected databases:

| target | ledger versions | structural checks | missing | drift |
| --- | ---: | ---: | ---: | ---: |
| staging (P0 validation) | 487 | 12/28 | 16 | 0 |
| production | 698 | 28/28 | 0 | 0 |

Ten public base tables (RLS) and two lifecycle/legal RPCs pass staging.
Six public producer/entitlement reader signatures and ten private stores are
absent. Production presence/ACL/RLS is not proof of actual RLS isolation,
correct private routine bodies, data completeness, or application acceptance.
No production industrial or customer rows were read by the inventory.

## Migration reconciliation — NOT an install manifest

Observed Git filenames on the pinned main vs registered production history.
Staging lacks these exact production versions and the sixteen objects above.
Different historical timestamps do not establish that the Git SQL matches the
installed statements. The following is the first dependency inventory, not a
closed transitive dependency graph or a sequence authorized for replay.

| Git version | Production version | Suffix | Git blob |
| --- | --- | --- | --- |
| 20261113104500 | 20261113132436 | net_pro_catalog1b_scoped_access_coverage | 8d68f63e110d5ac6634f9cad4df4b30de83cdd02 |
| 20261116112000 | 20261116101319 | net_pro_producers1_catalog_links | 39dd93e7bb3dfaf9b789306809f5029d2bcbb833 |
| 20261116123000 | 20261116112156 | net_pro_producers1_firstparty_technical_claims | df29d0f3b1d1f62812d47b9c205d075ef6a36056 |
| 20261116145000 | 20261116123551 | net_pro_producers1_auto1_source_queue | cf44587243caeed7207e3f4004b67859b1943c6f |
| 20261116174500 | 20261116143221 | net_pro_producers1_auto1a3_pages_queue | e02d86eec9bb62d13274d2aa095d838e009bb3d6 |
| 20261118190000 | 20261118125631 | net_producers_structured_autopublish_owner_moderation | 8ee67711081534ea370e0bb1ea4719d14ef6b9cd |
| 20261118193000 | 20261118133147 | net_producers_c3_pdf_real_size_rows | 924a94ed49d0b2a9e7e7813ba5c26fe484ddb776 |
| 20261119013000 | 20261118141751 | net_eu_tubifici1_c1_factory_proofs_and_guarded_release | a892aa59f439a0f04af843c1c8583d6077abbc0c |
| 20261119030000 | 20261118153435 | net_eu_tubifici1_c2_factory_evidence_pro | c0443a982297a20c0671b6b2fac1ff228f6f173b |
| 20261119093000 | 20261119084145 | net_eu_tubifici1_d5_automatic_source_operators | 2b315f9ad738c00a35b9e8dad9ab79b8dc9cd872 |
| 20261119115904 | 20261119115904 | net_eu_tubifici1_d5d_technical_pro_claims | 17e1b7ffce71e9b48c2ff0aa47ba6200e758e55c |
| 20261123180000 | 20261123164126 | net_producers_filters1_directory | ec2deeace7578ac286afe98a82d4c18f01c8b095 |
| 20261123190000 | 20261123171014 | net_producers_filters2_step1_removals_pdf_rows | 0792fa724e0531db81e132c3cd508f0b68224352 |

Base PA1.3 reader already exists in staging despite ledger timestamp divergence.
Check definitions and dependencies rather than reapplying a similarly named file.
The legacy migrations include first-party seed inserts, entitlement event writers,
crawler queues, producer auto-publication triggers, owner moderation, and EU
publication functions. Further dependencies include catalog grant/intake helpers,
EU identity evidence and seed matches, and governance. Never replay these as an
unreviewed bundle or use a migration repair to manufacture parity.

OPS1 currently has a closed registry; the new #1734 owner workflow dispatch is
AUTOFEED5-only. A separately reviewed staging-only recovery batch with exact
source/ledger reconciliation, disposable PostgreSQL rollback rehearsal, schema
and ACL acceptance, protected PLAN and distinct APPLY is still needed. Coordinate
this with OPS1/Niki; do not extend the active AUTOFEED5 batch or change its runner
in this PR. No new migration has been written or applied.

## Authenticated RPC acceptance (prepared, not hosted-tested)

Local: python -m unittest discover -s scripts/maintenance -p test_super_ai1_b2a_acceptance.py -v
(12 tests passed in the isolated local workdir). The Python standard-library
runner uses the fixed staging project and permits only known read endpoints,
with redirects disabled. Its receipt omits IDs, source contents and credentials.
JWT payload inspection only rejects incompatible inputs; Supabase Auth and RPCs
must verify the genuine session. No service credentials, impersonation, token
minting, invitation claims, grants or revocations.

After structural readiness and approved data availability, the owner-authorized
test environment supplies a short-lived publishable key/session set using these
input names (not secrets committed or configured by this change):
SUPER_AI1_STAGING_PUBLISHABLE_KEY,
SUPER_AI1_STAGING_FIXTURES (JSON mapping IT/EU/FREE to user_id and organization_id),
SUPER_AI1_STAGING_IT_TOKEN, SUPER_AI1_STAGING_EU_TOKEN,
SUPER_AI1_STAGING_FREE_TOKEN. Use three distinct reserved synthetic single-membership
organizations, no platform-admin or legacy full-network access, accepted terms
and unsuspended accounts. Owner provision/revocation remains a separate governed
operation. Do not copy real customer data or put credentials in Git, chat or Notion.

Run from the authorized environment:
python scripts/maintenance/super_ai1_b2a_acceptance.py --run-staging

Requires at least one source-backed candidate and technical claim in each
bounded Italy/RO page, and one Italy official catalog link. Italy filters
EN 10219 / S355J2H; Romania first page is a directory sample, not a full search.
EU access includes IT; IT-only never grants RO. Eight negative checks must deny
access (not return empty success), including unauthorized territory, no PRO,
cross-tenant and anonymous. Revalidate sessions/memberships/entitlements before
receipt. Do not confuse observations with combined SKU, available stock or RFQ
eligibility. Empty positive fixtures are blocked, not counted as success.

This receipt is RPC smoke acceptance only. Live membership/entitlement revocation,
application wrapper and chat/browser acceptance remain separate gates. The local
mock tests include a membership-loss scenario; they are not hosted auth evidence.
Only after a valid hosted receipt and real wrapper acceptance can B.2.A close.
