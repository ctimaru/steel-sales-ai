-- GEO4.C1 | Local rehearsal against synthetic parent tables only.
-- Run after the existing isolated acceptance, which creates the test roles.
-- No hosted credentials, existing companies, migration history writes or cron.
\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database() <> 'geo4_stage_ci' OR current_user <> 'postgres'
 THEN RAISE EXCEPTION 'Disposable geo4_stage_ci required'; END IF;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA private;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(auth.jwt()->>'sub','')::uuid
$$;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE public.network_company_discovery_runs(id uuid PRIMARY KEY);
CREATE TABLE public.network_companies (
 id uuid PRIMARY KEY, legal_name text NOT NULL, country_code text NOT NULL,
 website_domain text NOT NULL, website_url text NOT NULL,
 publication_status text NOT NULL DEFAULT 'published',
 claimed_status text NOT NULL DEFAULT 'unclaimed',
 verification_status text NOT NULL DEFAULT 'unverified',
 archived_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
-- Deliberately model the observed missing publication_actor_type column.
-- The minimum C1 schema repair must not change shared publication governance.
CREATE TABLE public.network_company_discovery_candidates (
 id uuid PRIMARY KEY, run_id uuid NOT NULL, promoted_company_id uuid NOT NULL,
 country_code text NOT NULL DEFAULT 'IT', review_status text NOT NULL DEFAULT 'published',
 canonical_domain text NOT NULL, personal_data_detected boolean DEFAULT false,
 personal_data_fields text[] DEFAULT '{}', match_company_id uuid,
 match_signals jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.network_facilities (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL,
 name text, facility_type text, city text, region text, country_code text,
 publication_status text, verification_status text, archived_at timestamptz
);
CREATE TABLE public.network_it_municipalities (
 istat_code text PRIMARY KEY, municipality_name text NOT NULL,
 region_name text NOT NULL, province_code text NOT NULL, province_name text NOT NULL,
 is_current boolean NOT NULL DEFAULT true
);
CREATE TABLE public.network_it_geo_evidence_candidates(company_id uuid);
CREATE TABLE public.network_netfast3_suppressed_domains(domain text);

BEGIN;
SET LOCAL sss.geo4_stage_repair='local-review';
\ir network_geo4_c1_staging_schema_rehearsal.sql
COMMIT;

DO $check$
DECLARE v_relation text;
BEGIN
 FOREACH v_relation IN ARRAY ARRAY[
  'private.net_it_auto2_evidence','private.net_it_auto3_publications',
  'private.net_it_region_geo_auto_policy','private.net_it_region_official_locality_observations',
  'private.net_it_region_geo_auto_ledger','private.net_it_piemonte2_contact_research',
  'private.net_geo3b_backfill_policy','private.net_geo3b_contact_research'
 ] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass(v_relation) AND relrowsecurity)
     OR has_table_privilege('anon',v_relation,'SELECT')
     OR has_table_privilege('authenticated',v_relation,'SELECT')
     OR has_table_privilege('service_role',v_relation,'SELECT')
  THEN RAISE EXCEPTION 'Restored private relation boundary failed'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM private.net_it_region_geo_auto_policy WHERE enabled)
    OR EXISTS(SELECT 1 FROM private.net_geo3b_backfill_policy WHERE enabled OR daily_claim_cap<>360)
 THEN RAISE EXCEPTION 'Rehearsal enabled a policy'; END IF;
 IF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public'
   AND table_name='network_company_discovery_candidates' AND column_name='publication_actor_type')
 THEN RAISE EXCEPTION 'Shared publication governance changed'; END IF;
 IF md5((SELECT prosrc FROM pg_proc WHERE oid='public.net_geo3b_contact_claim(integer)'::regprocedure))
    <> 'bad44427487ede51054d345885ee0e0b'
    OR md5((SELECT prosrc FROM pg_proc WHERE oid='public.net_geo3b_contact_record(uuid,uuid,text,integer,text,text,text,text,text)'::regprocedure))
    <> '8819f32edef15a9b4f1866052004a470'
    OR md5((SELECT prosrc FROM pg_proc WHERE oid='private.net_it_region_official_text_geo_publish(text,integer,boolean)'::regprocedure))
    <> '3d79c2cd69ab48e0c906f42d70b36df1'
    OR md5((SELECT prosrc FROM pg_proc WHERE oid='private.net_geo3b_official_text_cycle(integer,boolean)'::regprocedure))
    <> 'd1312ea9406dff0e2bd927204ce84d10'
 THEN RAISE EXCEPTION 'Restored function body drift'; END IF;
END
$check$;
\ir ../../migrations/20261203124402_net_geo4_c1_attempt_budget.sql

BEGIN;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims='{"role":"service_role"}';
DO $$ BEGIN
 IF public.net_geo3b_contact_claim(5)->>'status' IS DISTINCT FROM 'policy_disabled'
 THEN RAISE EXCEPTION 'Migration enabled previously disabled policy'; END IF;
END $$;
RESET ROLE;
SET LOCAL request.jwt.claims='{}';
DO $$ BEGIN
 IF private.net_geo3b_official_text_cycle(25,true)->>'status' IS DISTINCT FROM 'policy_disabled'
 THEN RAISE EXCEPTION 'Publisher must remain disabled'; END IF;
END $$;

-- Temporary synthetic fixtures, including explicit synthetic authorization.
-- Never use a real company, auth identity, website or publication on hosted DB.
INSERT INTO auth.users VALUES('10000000-0000-0000-0000-000000000001');
INSERT INTO public.network_company_discovery_runs VALUES('10000000-0000-0000-0000-000000000002');
INSERT INTO public.network_companies(id,legal_name,country_code,website_domain,website_url)
VALUES('10000000-0000-0000-0000-000000000003','Synthetic Geo4 Company','IT',
       'geo4.example.test','https://geo4.example.test/');
INSERT INTO public.network_company_discovery_candidates(id,run_id,promoted_company_id,canonical_domain)
VALUES('10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000002',
       '10000000-0000-0000-0000-000000000003','geo4.example.test');
INSERT INTO private.net_it_auto2_evidence(id,candidate_id,source_run_id,reviewer_version,verdict,
 observed_domain,matched_company_name,page_evidence_hash,identity_confidence)
VALUES('10000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000004',
 '10000000-0000-0000-0000-000000000002','net-it-auto2-firstparty-v4',
 'identity_supported','geo4.example.test',true,repeat('a',64),.96);
INSERT INTO private.net_it_auto3_publications(candidate_id,company_id,evidence_id,authorized_by)
VALUES('10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000003',
       '10000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000001');
INSERT INTO public.network_it_municipalities VALUES('024116','Vicenza','Veneto','VI','Vicenza',true);
INSERT INTO private.net_it_region_geo_auto_policy(region,enabled,owner_decision)
VALUES('Veneto',true,'synthetic-rollback-only');
UPDATE private.net_geo3b_backfill_policy SET enabled=true,daily_claim_cap=1 WHERE singleton;

SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims='{"role":"service_role"}';
DO $flow$
DECLARE lease jsonb; saved jsonb;
BEGIN
 lease:=public.net_geo3b_contact_claim(1);
 IF lease->>'claimed' IS DISTINCT FROM '1'
    OR lease->'items'->0->>'domain' IS DISTINCT FROM 'geo4.example.test'
 THEN RAISE EXCEPTION 'Restored claim did not find synthetic company'; END IF;
 saved:=public.net_geo3b_contact_record(
   (lease->'items'->0->>'company_id')::uuid,
   (lease->'items'->0->>'claim_token')::uuid,'sourced',1,
   'https://geo4.example.test/contatti/','Sede Via Industria 5, 36100 Vicenza (VI)',
   '36100','Vicenza','VI');
 IF saved->>'observations_recorded' IS DISTINCT FROM '1'
    OR saved->>'published' IS DISTINCT FROM '0'
 THEN RAISE EXCEPTION 'Restored record contract failed'; END IF;
 IF public.net_geo3b_contact_claim(1)->>'status' IS DISTINCT FROM 'daily_limit_reached'
 THEN RAISE EXCEPTION 'Versioned cap did not stop subsequent claim'; END IF;
END
$flow$;
RESET ROLE;
SET LOCAL request.jwt.claims='{}';
DO $preview$
DECLARE r jsonb;
BEGIN
 r:=private.net_geo3b_official_text_cycle(25,true);
 IF r->>'ready' IS DISTINCT FROM '1' OR r->>'published' IS DISTINCT FROM '0'
    OR (SELECT count(*) FROM private.net_geo4_claim_attempts)<>1
    OR EXISTS(SELECT 1 FROM public.network_facilities)
 THEN RAISE EXCEPTION 'Restored publisher preview or ledger failed'; END IF;
END
$preview$;
ROLLBACK;

DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.network_companies)
    OR EXISTS(SELECT 1 FROM private.net_geo4_claim_attempts)
    OR EXISTS(SELECT 1 FROM private.net_geo3b_backfill_policy WHERE enabled OR daily_claim_cap<>360)
    OR EXISTS(SELECT 1 FROM private.net_it_region_geo_auto_policy)
 THEN RAISE EXCEPTION 'Synthetic acceptance did not roll back cleanly'; END IF;
END $$;
\echo 'GEO4.C1 staging-schema rehearsal PASS: exact prior functions, private relations, disabled policy, versioned ledger, synthetic claim and record, dry-run publisher, rollback.'
