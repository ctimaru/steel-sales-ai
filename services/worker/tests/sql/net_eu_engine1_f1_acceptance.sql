-- F1 read-only acceptance, run after real E2/E3 SQL fixture acceptance.
-- The auth.users and auth.uid shim here emulate Supabase only in disposable CI;
-- actual platform owner foundation migration is loaded unchanged.
INSERT INTO auth.users(id) VALUES
 ('00000000-0000-4000-8000-000000000101'),
 ('00000000-0000-4000-8000-000000000102');
INSERT INTO public.platform_user_roles(user_id,role,status)
 VALUES('00000000-0000-4000-8000-000000000101','platform_superadmin','active');
INSERT INTO public.network_companies(legal_name,country_code,website_domain,publication_status,archived_at) VALUES
 ('Synthetic IT published','IT','monitor-it.example','published',NULL),
 ('Synthetic RO published','RO','monitor-ro.example','published',NULL),
 ('Synthetic DE published','DE','monitor-de.example','published',NULL),
 ('Synthetic other published','FR','monitor-fr.example','published',NULL),
 ('Synthetic archived','IT','monitor-archived.example','published',clock_timestamp()),
 ('Synthetic draft','RO','monitor-draft.example','draft',NULL);

DO $acl$
BEGIN
 IF has_function_privilege('anon','public.net_eu_engine1_owner_monitor()','EXECUTE')
 OR has_function_privilege('service_role','public.net_eu_engine1_owner_monitor()','EXECUTE')
 OR has_function_privilege('anon','private.net_eu_engine1_owner_monitor()','EXECUTE')
 OR has_function_privilege('service_role','private.net_eu_engine1_owner_monitor()','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.net_eu_engine1_owner_monitor()','EXECUTE')
 OR NOT has_function_privilege('authenticated','private.net_eu_engine1_owner_monitor()','EXECUTE')
 OR has_function_privilege('authenticated','private.net_eu_engine1_dispatch_commit(jsonb,boolean)','EXECUTE')
 OR has_function_privilege('authenticated','private.net_eu_engine1_periodic_tick()','EXECUTE')
 OR has_table_privilege('authenticated','private.net_eu_engine1_periodic_runs','SELECT,INSERT,UPDATE,DELETE')
 OR has_table_privilege('authenticated','private.net_eu_engine1_queue','SELECT,INSERT,UPDATE,DELETE')
 THEN RAISE EXCEPTION 'F1: privilege regression'; END IF;
 IF (SELECT prosecdef FROM pg_proc WHERE oid='public.net_eu_engine1_owner_monitor()'::regprocedure)
 OR NOT (SELECT prosecdef FROM pg_proc WHERE oid='private.net_eu_engine1_owner_monitor()'::regprocedure)
 THEN RAISE EXCEPTION 'F1: definer boundary regression'; END IF;
END;
$acl$;

BEGIN READ ONLY;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','',true);
DO $deny$
BEGIN
 BEGIN
  PERFORM public.net_eu_engine1_owner_monitor();
  RAISE EXCEPTION 'F1: missing identity allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$deny$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
DO $deny$
BEGIN
 BEGIN
  PERFORM public.net_eu_engine1_owner_monitor();
  RAISE EXCEPTION 'F1: non-owner allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM private.net_eu_engine1_owner_monitor();
  RAISE EXCEPTION 'F1: private direct call allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$deny$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
DO $owner$
DECLARE s jsonb; ro jsonb; de jsonb;
BEGIN
 s:=public.net_eu_engine1_owner_monitor();
 SELECT value INTO ro FROM jsonb_array_elements(s->'markets') WHERE value->>'country'='RO';
 SELECT value INTO de FROM jsonb_array_elements(s->'markets') WHERE value->>'country'='DE';
 IF s->>'contract'<>'net-eu-owner-monitor-v1'
 OR s->>'scope'<>'owner_aggregate_read_only'
 OR s#>>'{network,total_published}'<>'4'
 OR s#>>'{network,it_published}'<>'1'
 OR s#>>'{network,other_published}'<>'1'
 OR ro->>'published'<>'1' OR de->>'published'<>'1'
 OR ro->>'handoffs_24h'<>'1' OR de->>'handoffs_24h'<>'2'
 OR ro->>'shared_intake_remaining'<>'0'
 OR de->>'ready'<>'0'
 OR s->>'runs_24h'<>'6' OR s->>'errors_24h'<>'3'
 OR s#>>'{periodic,state}'<>'expired'
 OR jsonb_array_length(s->'runs')<>6 OR jsonb_array_length(s->'history')<>7
 OR s->'cron' IS DISTINCT FROM 'null'::jsonb
 OR s::text ~* '(gers_id|seed_id|evidence_ref|fingerprint|token|domain|return_message|command|research_id|example)'
 THEN RAISE EXCEPTION 'F1: aggregate contract mismatch %',s; END IF;
END;
$owner$;
ROLLBACK;

-- Revocation takes effect on the next read, even with unchanged synthetic JWT.
UPDATE public.platform_user_roles SET status='revoked',revoked_at=now()
 WHERE user_id='00000000-0000-4000-8000-000000000101';
BEGIN READ ONLY;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
DO $revoked$
BEGIN
 BEGIN
  PERFORM public.net_eu_engine1_owner_monitor();
  RAISE EXCEPTION 'F1: revoked owner allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$revoked$;
ROLLBACK;
UPDATE public.platform_user_roles SET status='active',revoked_at=NULL
 WHERE user_id='00000000-0000-4000-8000-000000000101';

-- Synthetic cron CATALOG fixture, not an actual pg_cron scheduling test.
-- Exercise projection and exact matching without installing/starting cron.
CREATE SCHEMA cron;
CREATE TABLE cron.job(jobid bigint PRIMARY KEY,jobname text,schedule text,command text,database text,username text,active boolean);
CREATE TABLE cron.job_run_details(jobid bigint,command text,database text,username text,status text,start_time timestamptz,return_message text);
INSERT INTO cron.job VALUES(1,'net-eu-engine1-periodic-v1','*/15 * * * *',
 'SET lock_timeout = ''3s''; SET statement_timeout = ''45s''; SELECT private.net_eu_engine1_periodic_tick();',
 current_database(),'postgres',true),
 (2,'foreign','* * * * *','select 1',current_database(),'postgres',true);
INSERT INTO cron.job_run_details SELECT jobid,command,database,username,'failed',clock_timestamp()-interval '1 minute','SYNTHETIC PRIVATE ERROR DETAIL' FROM cron.job;
BEGIN READ ONLY;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
DO $cron$
DECLARE s jsonb;
BEGIN
 s:=public.net_eu_engine1_owner_monitor();
 IF s#>>'{cron,state}'<>'scheduled' OR s#>>'{cron,failures_24h}'<>'1'
 OR s#>>'{cron,last_run_at}' IS NULL OR s::text LIKE '%SYNTHETIC PRIVATE ERROR DETAIL%'
 THEN RAISE EXCEPTION 'F1: cron aggregate mismatch'; END IF;
END;
$cron$;
ROLLBACK;
INSERT INTO cron.job SELECT 3,'duplicate',schedule,command,database,username,active FROM cron.job WHERE jobid=1;
BEGIN READ ONLY;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
DO $conflict$
DECLARE s jsonb;
BEGIN
 s:=public.net_eu_engine1_owner_monitor();
 IF s#>>'{cron,state}'<>'configuration_conflict' OR s#>'{cron,failures_24h}' IS DISTINCT FROM 'null'::jsonb
 THEN RAISE EXCEPTION 'F1: duplicate cron represented as healthy'; END IF;
END;
$conflict$;
ROLLBACK;
DO $final$
BEGIN
 IF (SELECT count(*) FROM private.net_eu_engine1_periodic_runs)<>6
 OR (SELECT count(*) FROM private.net_eu_engine1_dispatch_cycles)<>2
 OR (SELECT count(*) FROM public.network_companies)<>6
 THEN RAISE EXCEPTION 'F1: unexpected writes'; END IF;
 RAISE NOTICE 'EU_F1_SQL_PASS: real owner foundation, read-only aggregate, revoked/non-owner denied, canonical counts, receipt/ledger metrics, bounded history, optional exact cron projection and no private source data';
END;
$final$;
