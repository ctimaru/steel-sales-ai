# NETWORK-GEO4.C1 — Hosted staging prerequisite reconciliation

## Evidence and scope (3 December 2026)

Read-only catalog comparison of production and the existing staging project. Main reference: `26300fb6427f720862f69ac14bdee7365ecbb676`. C1 migration `20261203124402_net_geo4_c1_attempt_budget.sql` has passed the original isolated attempt/lease/concurrency test, P0 full local rebuild and FLOW1/Chrome acceptance at head `963083c30914543d9d8e4e419da9569421eee014`. The following is a targeted prerequisite audit, not approval to apply missing history or a claim of full staging parity.

Production holds all eight required private relations. Hosted staging has none:
- net_it_auto2_evidence
- net_it_auto3_publications
- net_it_region_geo_auto_policy
- net_it_region_official_locality_observations
- net_it_region_geo_auto_ledger
- net_it_piemonte2_contact_research
- net_geo3b_backfill_policy
- net_geo3b_contact_research

All eight production tables have RLS enabled, postgres ownership, no application-role table grants, no RLS policies and no custom triggers. All FK target relations exist in staging. Five of six compared public parent tables have the same column signature; network_company_discovery_candidates differs by the missing publication_actor_type column. The existing matcher crawl_it4_match_municipality(text,text) has identical function-body digest (484b9abd418247a0c6abe03b1632cd96) and service-only EXECUTE in both environments. Staging lacks the four routines below.

| Routine | Production body MD5 | Access |
|---|---|---|
| public.net_geo3b_contact_claim(integer) | bad44427487ede51054d345885ee0e0b | service_role only |
| public.net_geo3b_contact_record(uuid,uuid,text,integer,text,text,text,text,text) | 8819f32edef15a9b4f1866052004a470 | service_role only |
| private.net_it_region_official_text_geo_publish(text,integer,boolean) | 3d79c2cd69ab48e0c906f42d70b36df1 | maintenance postgres only |
| private.net_geo3b_official_text_cycle(integer,boolean) | d1312ea9406dff0e2bd927204ce84d10 | maintenance postgres only |

No matching IT automatic publisher or GEO3/Piemonte cron jobs were found in staging. Production cap is 360. Stage history contains 459 versions, latest 20261202130838. Nineteen directly identified AUTO1/2/3, Piemonte and GEO3 migration entries are absent from staging. All 19 were compared with the same-name repository file: 16 byte-exact, 3 equal after trimming outer whitespace only. Thirteen have mismatched repository vs actual remote timestamps. This is not a complete dependency closure for restoring the whole Italian discovery pipeline.

## Authoritative version mapping (do not replay as a batch)

| Historical name | Production history version | Repository filename timestamp | Production stored SQL MD5 |
|---|---|---|---|
| net_it_auto1_delegated_publisher | 20261111094918 | 20261110162000 | 52632df1f529b440c486f2c35c315311 |
| net_it_auto2_first_party_review_queue | 20261111095032 | 20261110174000 | f8bf5676171ffe68dd30612b6914dd27 |
| net_it_auto3_facts_only_release | 20261111095201 | 20261110183000 | 004fba67bf690be0d143d412d6f68e28 |
| net_it_auto3_cap1000_owner_reauthorization | 20261116104344 | 20261116122500 | 173404cbb26a7f79f3e72809b22ba3d7 |
| net_it_piemonte1_regional_geo_agent | 20261116105347 | 20261116110000 | 11c704c86e38354c9253bdd7412b73bd |
| net_it_piemonte1_auto3_postal_geo | 20261116112700 | 20261116141000 | c4f536a88b74f18bc283483837ac8cf5 |
| net_it_piemonte1_official_text_geo | 20261116114816 | 20261116150000 | 7a9b2f0299f4b317cff9fc697e51b758 |
| net_it_piemonte1_autogeo_evidence | 20261116122509 | 20261116160000 | 78c8b8ea99db86a933456d0c83f44902 |
| net_it_piemonte2_contact_research | 20261116125934 | 20261116173000 | c94401f263e4ebc6acd2d96b0bcba048 |
| net_it_piemonte3_address_variants | 20261116145144 | 20261116183000 | 067975e5295ee8ab8f9ae32622e0eec0 |
| net_it_piemonte1_bad_name_retry_queue | 20261117110940 | 20261117120500 | 421d4562ad6033772e9cb3d061499cab |
| net_it_auto2_street_cta_name_guard | 20261118113500 | 20261118113500 | 8fa105ec1a007f75cd57b08d0ada9b20 |
| net_it_auto2_credits_name_guard | 20261118225931 | 20261118225931 | eda7171bb9027a761ff0b38ef8179ed9 |
| net_it_auto3_corporate_di_firstparty | 20261119111720 | 20261119123000 | f1454415d097a0d924b492ca1387e028 |
| net_it_auto3_di_guard_rollback | 20261119113156 | 20261119125357 | ea3e4caf0a68cd990d609f5bdea1ebe4 |
| net_geo3_national_evidence_cycle | 20261201150136 | 20261201150136 | c229fc774c88d09fdc97c1f3c3c7efe8 |
| net_geo3b_official_contact_recovery | 20261201150157 | 20261201150157 | 86dd7bf9f6e0c18d98d4a22de5148eef |
| net_geo3b_claim_lease_recovery | 20261201152225 | 20261201152225 | fd675945ea37bb76e9d679a497241b6b |
| net_geo3c_priority_official_cycle | 20261201153632 | 20261201153632 | 3eb13a256ebd304c55a2cdcb4648383c |

AUTO1/2/3 initial files are the three trim-equal comparisons. Other rows exact as observed. Do not repair migration history or rename shared repository history in this candidate. Several source scripts contain automatic schedule registration, policy activation, or changes to shared publishing governance. Historical production authorizations do not belong on staging.

## Targeted schema-only rehearsal

The paired SQL files under supabase/ci/candidates restore only the eight missing private relations and four exact routine bodies in a disposable local PostgreSQL 17 database named geo4_stage_ci. Table columns/defaults/checks/FKs/indexes are derived from read-only production catalog metadata; no production records are copied. The restore fails if any of the twelve objects already exists, or unless the disposable database and explicit local-review marker match. All private tables remain inaccessible to ordinary application roles. The only initial policy row is disabled with cap 360. Regional policy remains empty; no cron, history rewrite, public schema modification or automatic activation.

The local test models the missing staging public attribution column without altering the shared publication governance, applies the actual C1 migration to the restored schema, checks exact old body digests, ACL/RLS and disabled policy, then performs one synthetic claim/record/maintenance dry-run and verifies that the ledger charges exactly once and publishes nothing. Synthetic writes roll back.

This rehearsal is NOT a hosted staging migration, and does not restore the AUTO3 publisher itself, AUTO3 policy/events, or shared AUTO1 publication guard. Full Italian discovery parity and the public attribution/review-integrity contract require separate reconciliation. No false claim of historical migrations having been applied.

## Required hosted staging release path

1. Recheck exact current staging catalog, FK parent column/key compatibility, ownership/ACLs and active jobs; compare all touched objects against pinned production source. Reject partial schema or unexpected changes.
2. Independently review a dedicated fixed-target staging-only maintenance operation for GEO4. The existing MAINT-ACCESS1 ingress is explicitly DE-only; do not reuse it, bypass it with arbitrary SQL, or adapt the local-only guard to permit arbitrary targets. Do not change production credentials, grant access, or enable automatic jobs.
3. Rehearse the exact approved schema-only repair in rollback on staging. Only after target/gate/manifest checks may the minimal approved repair be committed, with all policies disabled and no copied production data. Check object signatures and private ACLs. Reconcile the public attribution contract separately before any real AUTO3 use.
4. Via official CLI, dry-run an isolated history workspace containing the exact already-applied versions plus C1; apply only 20261203124402 and verify history and body. No reset, repair or global push.
5. Confirm C1 on hosted staging with synthetic data, policy disabled after test; do not schedule anything. Production cutover and gradual cap changes are separate, with drain guard and current exact review/gates.

## Live GEO4.D evidence

PR #1681 merged at main 26300fb. First real batch [47109911578](https://github.com/ctimaru/steel-sales-ai/actions/runs/47109911578): 20 claims, 18 processed, 11 sourced, 5 no evidence, 2 ambiguous, 2 exact ISTAT unresolved; zero HTTP 400 record rejections or timeouts. Outcome partial remains correct. Previous batch 5 sourced/20 and 7 errors/20. Different cohorts; not a controlled experiment or sustained throughput guarantee. Latest readback 40 sourced total, 32 with published facilities (8 awaiting maintenance publication). No Vercel web deployment: worker-only automatic attempt canceled by existing ignore policy. No hosted writes in the staging audit.
