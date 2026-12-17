-- F3 acceptance uses real RO/DE and owner foundation migrations, then
-- schema-compatible IT fixtures for the observed production columns only.
-- Never execute on a hosted database.
DO $acl$
DECLARE role_name text;
BEGIN
 FOR role_name IN SELECT unnest(ARRAY['anon','service_role']) LOOP
   IF has_function_privilege(role_name,'public.net_eu_engine1_owner_intelligence()','EXECUTE')
    OR has_function_privilege(role_name,'private.net_eu_engine1_owner_intelligence()','EXECUTE')
   THEN RAISE EXCEPTION 'F3: unexpected grant %',role_name; END IF;
 END LOOP;
 IF NOT has_function_privilege('authenticated','public.net_eu_engine1_owner_intelligence()','EXECUTE')
 OR NOT has_function_privilege('authenticated','private.net_eu_engine1_owner_intelligence()','EXECUTE')
 OR (SELECT prosecdef FROM pg_proc WHERE oid='public.net_eu_engine1_owner_intelligence()'::regprocedure)
 OR NOT (SELECT prosecdef FROM pg_proc WHERE oid='private.net_eu_engine1_owner_intelligence()'::regprocedure)
 THEN RAISE EXCEPTION 'F3: privilege boundary regression'; END IF;
END;
$acl$;
BEGIN READ ONLY;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','',true);
DO $deny$
BEGIN
 BEGIN
  PERFORM public.net_eu_engine1_owner_intelligence();
  RAISE EXCEPTION 'F3: missing identity allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$deny$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
DO $deny$
BEGIN
 BEGIN
  PERFORM private.net_eu_engine1_owner_intelligence();
  RAISE EXCEPTION 'F3: nonowner private read allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.net_eu_engine1_owner_intelligence();
  RAISE EXCEPTION 'F3: nonowner read allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$deny$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
DO $missing$
DECLARE s jsonb;
BEGIN
 s:=public.net_eu_engine1_owner_intelligence();
 IF s#>'{italy,queue}' IS DISTINCT FROM 'null'::jsonb
 OR s#>'{italy,runs}' IS DISTINCT FROM 'null'::jsonb
 OR s#>'{italy,reviews}' IS DISTINCT FROM 'null'::jsonb
 OR s#>'{italy,publications}' IS DISTINCT FROM 'null'::jsonb
 OR s#>>'{stock,total}'<>'4' OR s#>>'{stock,IT}'<>'1'
 OR s#>'{germany,publications}' IS DISTINCT FROM 'null'::jsonb
 OR s->'provider_runtime' IS DISTINCT FROM 'null'::jsonb
 OR s->'billed_cost' IS DISTINCT FROM 'null'::jsonb
 THEN RAISE EXCEPTION 'F3: missing source or stock mismatch %',s; END IF;
END;
$missing$;
ROLLBACK;

-- Existing D2B cross-catalog fixture already supplies the domain column.
ALTER TABLE private.net_it_seed1_domains ADD PRIMARY KEY(domain),
 ADD COLUMN status text NOT NULL DEFAULT 'staged', ADD COLUMN claimed_at timestamptz;
CREATE TABLE private.net_it_seed1_index_sources(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),enabled boolean NOT NULL,last_harvested_at timestamptz);
CREATE TABLE private.net_it_seed1_policy(singleton boolean PRIMARY KEY,enabled boolean NOT NULL,daily_crawl_cap integer NOT NULL,expires_at timestamptz);
CREATE TABLE private.net_it_auto2_evidence(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),candidate_id uuid NOT NULL,reviewed_at timestamptz NOT NULL,verdict text NOT NULL);
CREATE TABLE private.net_it_auto1_publications(candidate_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid NOT NULL,published_at timestamptz NOT NULL);
CREATE TABLE private.net_it_auto3_publications(candidate_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid NOT NULL,published_at timestamptz NOT NULL);
CREATE TABLE private.net_it_auto3_policy(singleton boolean PRIMARY KEY,enabled boolean NOT NULL,daily_cap integer NOT NULL,expires_at timestamptz);
CREATE TABLE public.network_company_discovery_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),country_code text,source_type text,source_reference text,status text,candidate_count integer,skipped_count integer,error_count integer,exact_match_count integer,started_at timestamptz,completed_at timestamptz);
-- Test secrets/identifiers are intentionally not projected.
INSERT INTO private.net_it_seed1_domains VALUES
 ('staged-a.example','staged',NULL),('staged-b.example','staged',NULL),
 ('claimed-a.example','claimed',now()-interval '20 minutes'),
 ('candidate-a.example','candidate',now()-interval '2 hours'),
 ('old.example','unreachable',now()-interval '2 days'),
 ('future.example','candidate',now()+interval '1 hour');
INSERT INTO private.net_it_seed1_index_sources(enabled,last_harvested_at) VALUES
 (true,now()-interval '10 minutes'),(true,NULL),(false,now()-interval '1 hour');
INSERT INTO private.net_it_seed1_policy VALUES(true,true,5000,now()+interval '1 day');
INSERT INTO private.net_it_auto3_policy VALUES(true,true,1000,now()+interval '1 day');
INSERT INTO public.network_company_discovery_runs(country_code,source_type,source_reference,status,candidate_count,skipped_count,error_count,exact_match_count,started_at,completed_at) VALUES
 ('IT','other','net-it-seed1','completed',3,4,1,1,now()-interval '22 minutes',now()-interval '20 minutes'),
 ('IT','other','net-it-seed1','completed',2,NULL,0,0,now()-interval '5 minutes',now()-interval '10 minutes'),
 ('IT','other','net-it-seed1','failed',0,0,2,0,now()-interval '8 minutes',now()-interval '7 minutes'),
 ('IT','other','net-it-seed1-other','completed',999,999,999,999,now()-interval '10 minutes',now()-interval '9 minutes'),
 ('DE','other','net-it-seed1','completed',999,999,999,999,now()-interval '10 minutes',now()-interval '9 minutes'),
 ('IT','other','net-it-seed1','completed',999,999,999,999,now()+interval '1 hour',now()+interval '2 hours');
INSERT INTO private.net_it_auto2_evidence(candidate_id,reviewed_at,verdict)
 SELECT '00000000-0000-4000-8000-000000000111',now()-interval '1 minute',v
 FROM unnest(ARRAY['identity_supported','identity_supported','needs_human','blocked']) v;
INSERT INTO private.net_it_auto2_evidence(candidate_id,reviewed_at,verdict)
 VALUES('00000000-0000-4000-8000-000000000111',now()+interval '1 hour','identity_supported');
-- One company appears in both ledgers. The merged count deduplicates it.
INSERT INTO private.net_it_auto1_publications(company_id,published_at)
 SELECT id,now()-interval '20 minutes' FROM public.network_companies WHERE website_domain='monitor-it.example';
INSERT INTO private.net_it_auto3_publications(company_id,published_at)
 SELECT id,now()-interval '10 minutes' FROM public.network_companies WHERE website_domain='monitor-it.example';
INSERT INTO private.net_it_auto3_publications(company_id,published_at)
 SELECT id,now()-interval '2 hours' FROM public.network_companies WHERE website_domain='monitor-archived.example';
INSERT INTO private.net_it_auto3_publications(company_id,published_at)
 SELECT id,now()-interval '2 days' FROM public.network_companies WHERE website_domain='monitor-it.example';
INSERT INTO private.net_it_auto3_publications(company_id,published_at)
 SELECT id,now()+interval '1 hour' FROM public.network_companies WHERE website_domain='monitor-it.example';

-- Add native outcomes on actual existing ledger schemas. A cross-window
-- completion must count in the result denominator, not as a new claim.
INSERT INTO private.net_ro_auto1_crawl_log(lease_token,seed_id,claimed_at,finished_at,outcome)
 SELECT gen_random_uuid(),id,now()-interval '25 hours',now()-interval '30 minutes','supported'
 FROM private.network_web_research_seeds ORDER BY id LIMIT 1;
INSERT INTO private.net_de_review_attempts(token,domain,claimed_at,finished_at,outcome)
 SELECT gen_random_uuid(),domain,now()-interval '12 minutes',now()-interval '10 minutes','supported'
 FROM private.net_de_review_jobs ORDER BY domain LIMIT 1;
INSERT INTO private.net_de_review_attempts(token,domain,claimed_at,finished_at,outcome)
 SELECT gen_random_uuid(),domain,now()-interval '6 minutes',now()-interval '5 minutes','source_unreachable'
 FROM private.net_de_review_jobs ORDER BY domain LIMIT 1;
INSERT INTO private.network_ro14c_publication_links(research_id,seed_id,company_id,published_source_url,publication_wave,published_at)
 SELECT 'legacy-f3-fixture',gen_random_uuid(),id,'https://private.example','fixture',now()-interval '30 minutes'
 FROM public.network_companies WHERE website_domain='monitor-ro.example';

BEGIN READ ONLY;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
DO $data$
DECLARE s jsonb;
BEGIN
 s:=public.net_eu_engine1_owner_intelligence();
 IF s->>'contract'<>'net-eu-owner-intelligence-v1'
 OR s->>'day_timezone'<>'Europe/Rome'
 OR s#>>'{stock,total}'<>'4'
 OR s#>>'{italy,queue,waiting}'<>'2' OR s#>>'{italy,queue,claimed}'<>'1'
 OR s#>>'{italy,queue,claimed_domains_24h}'<>'2'
 OR s#>>'{italy,queue,daily_cap}'<>'5000' OR s#>>'{italy,queue,enabled_sources}'<>'2'
 OR s#>>'{italy,runs,completed_runs_24h}'<>'2'
 OR s#>>'{italy,runs,other_finished_runs_24h}'<>'1'
 OR s#>>'{italy,runs,candidates_24h}'<>'5'
 OR s#>'{italy,runs,skipped_24h}' IS DISTINCT FROM 'null'::jsonb
 OR s#>>'{italy,runs,errors_24h}'<>'3'
 OR s#>>'{italy,runs,duration_samples_24h}'<>'1'
 OR s#>>'{italy,runs,median_seconds_24h}'<>'120'
 OR s#>>'{italy,reviews,reviews_24h}'<>'4'
 OR s#>>'{italy,reviews,supported_24h}'<>'2'
 OR s#>>'{italy,publications,companies_24h}'<>'2'
 OR s#>>'{italy,publications,auto1_24h}'<>'1'
 OR s#>>'{italy,publications,auto3_24h}'<>'2'
 OR jsonb_array_length(s#>'{italy,publications,history}')<>7
 OR s#>>'{italy,publications,history,6,day}'<>(now() AT TIME ZONE 'Europe/Rome')::date::text
 OR s#>>'{romania,native,supported_24h}'<>'1'
 OR s#>>'{romania,native,finished_24h}'<>'1'
 OR s#>>'{romania,native,duration_samples_24h}'<>'1'
 OR s#>>'{romania,publications,companies_24h}'<>'1'
 OR s#>>'{germany,native,supported_24h}'<>'1'
 OR s#>>'{germany,native,finished_24h}'<>'2'
 OR s#>>'{germany,native,failures_24h}'<>'1'
 OR s#>>'{germany,native,median_seconds_24h}'<>'90'
 OR s->'provider_runtime' IS DISTINCT FROM 'null'::jsonb OR s->'billed_cost' IS DISTINCT FROM 'null'::jsonb
 OR s::text ~* '(\.example|candidate_id|company_id|lease_token|research_id|requested_by|error_message|estimated_cost)'
 THEN RAISE EXCEPTION 'F3: metric mismatch %',s; END IF;
END;
$data$;
ROLLBACK;

-- A missing native ledger must not suppress all other sources.
BEGIN;
ALTER TABLE private.net_de_review_attempts RENAME TO net_de_review_attempts_hidden_fixture;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
DO $partial$
DECLARE s jsonb;
BEGIN
 s:=public.net_eu_engine1_owner_intelligence();
 IF s#>'{germany,native}' IS DISTINCT FROM 'null'::jsonb
 OR s#>>'{italy,queue,waiting}'<>'2'
 OR s#>>'{romania,native,finished_24h}'<>'1'
 THEN RAISE EXCEPTION 'F3: missing national source broke unrelated metrics'; END IF;
END;
$partial$;
ROLLBACK;

UPDATE public.platform_user_roles SET status='revoked',revoked_at=now()
 WHERE user_id='00000000-0000-4000-8000-000000000101';
BEGIN READ ONLY;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
DO $revoked$
BEGIN
 BEGIN
  PERFORM public.net_eu_engine1_owner_intelligence();
  RAISE EXCEPTION 'F3: revoked owner allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$revoked$;
ROLLBACK;
UPDATE public.platform_user_roles SET status='active',revoked_at=NULL
 WHERE user_id='00000000-0000-4000-8000-000000000101';
DO $final$
BEGIN
 IF (SELECT count(*) FROM private.net_eu_engine1_periodic_runs)<>6
 OR (SELECT count(*) FROM private.net_eu_engine1_dispatch_cycles)<>2
 OR (SELECT count(*) FROM public.network_companies)<>6
 OR (SELECT count(*) FROM private.net_it_seed1_domains)<>6
 THEN RAISE EXCEPTION 'F3: unexpected writes'; END IF;
 RAISE NOTICE 'EU_F3_SQL_PASS: real owner and native ledgers, isolated IT schema fixture, optional sources, exact scope, UTC/Rome semantics, distinct receipts, evidence yields, duration, future exclusion and no billed-cost inference';
END;
$final$;
