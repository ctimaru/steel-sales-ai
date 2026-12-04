\set ON_ERROR_STOP on
INSERT INTO public.platform_user_roles(user_id,role,status)
 VALUES('00000000-0000-4000-8000-000000000101','platform_superadmin','active');
DO $acl$
DECLARE role_name text; f record; tab text;
BEGIN
 FOR role_name IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
  FOR f IN SELECT p.oid,p.proname,p.prosecdef FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='private' AND p.proname LIKE 'net_eu_engine1_ai_%' LOOP
   IF has_function_privilege(role_name,f.oid,'EXECUTE') OR f.prosecdef THEN RAISE EXCEPTION 'AI write ACL % %',role_name,f.proname; END IF;
  END LOOP;
  FOR tab IN SELECT unnest(ARRAY['net_eu_engine1_ai_trials','net_eu_engine1_ai_policy','net_eu_engine1_ai_policy_events','net_eu_engine1_ai_reservations']) LOOP
   IF has_table_privilege(role_name,'private.'||tab,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid=('private.'||tab)::regclass)
   THEN RAISE EXCEPTION 'AI ledger ACL % %',role_name,tab; END IF;
  END LOOP;
 END LOOP;
 IF has_function_privilege('anon','public.net_eu_engine1_owner_ai_budget()','EXECUTE')
  OR has_function_privilege('service_role','public.net_eu_engine1_owner_ai_budget()','EXECUTE')
  OR NOT has_function_privilege('authenticated','public.net_eu_engine1_owner_ai_budget()','EXECUTE')
  OR (SELECT prosecdef FROM pg_proc WHERE oid='public.net_eu_engine1_owner_ai_budget()'::regprocedure)
 THEN RAISE EXCEPTION 'AI budget read ACL'; END IF;
 IF private.net_eu_engine1_ai_reserve(gen_random_uuid(),repeat('a',64),repeat('b',64),now()+interval '4 minutes',repeat('c',64)) IS NOT NULL
 THEN RAISE EXCEPTION 'AI default on'; END IF;
END; $acl$;
BEGIN READ ONLY;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
DO $$ BEGIN
 BEGIN PERFORM public.net_eu_engine1_owner_ai_budget(); RAISE EXCEPTION 'nonowner read allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM private.net_eu_engine1_ai_recover(); RAISE EXCEPTION 'nonowner write allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
DO $$ DECLARE s jsonb; BEGIN
 s:=public.net_eu_engine1_owner_ai_budget();
 IF s->>'state'<>'unconfigured' OR s->>'daily_cap'<>'0' OR s->>'monthly_cap_microusd'<>'0'
 OR s->>'month_confirmed_microusd'<>'0' OR s::text ~ '(credential_binding|generation_id|trial_id|request_id|claim_token)' THEN RAISE EXCEPTION 'default read %',s; END IF;
 BEGIN PERFORM private.net_eu_engine1_ai_recover(); RAISE EXCEPTION 'owner browser write allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;

-- Helpers only in this test session. No live RPCs.
CREATE FUNCTION pg_temp.authorize(p_rev bigint,p_owner uuid DEFAULT '00000000-0000-4000-8000-000000000101',p_project text DEFAULT 'lwrrrphakpbjhbzljqhn')
RETURNS boolean LANGUAGE sql AS $$
 SELECT private.net_eu_engine1_ai_authorize(gen_random_uuid(),p_owner,p_rev,p_project,repeat('c',64),repeat('d',64),clock_timestamp()+interval '6 days',clock_timestamp()+interval '23 hours')
$$;
CREATE FUNCTION pg_temp.reserve(p_request uuid,p_digest text,p_semantic text,p_binding text DEFAULT repeat('c',64))
RETURNS jsonb LANGUAGE sql AS $$
 SELECT private.net_eu_engine1_ai_reserve(p_request,p_digest,p_semantic,clock_timestamp()+interval '4 minutes',p_binding)
$$;
DO $flow$
DECLARE p jsonb; rid uuid; tok uuid; req uuid:=gen_random_uuid(); trial uuid; rev bigint;
BEGIN
 IF pg_temp.authorize(0,'00000000-0000-4000-8000-000000000102') OR pg_temp.authorize(0,'00000000-0000-4000-8000-000000000101','ecrafjdummcdfycznitx')
 OR pg_temp.authorize(999) THEN RAISE EXCEPTION 'invalid activation accepted'; END IF;
 IF NOT pg_temp.authorize(0) OR pg_temp.authorize(1) THEN RAISE EXCEPTION 'activation CAS'; END IF;
 IF pg_temp.reserve(req,repeat('a',64),repeat('b',64),repeat('e',64)) IS NOT NULL THEN RAISE EXCEPTION 'wrong key binding'; END IF;
 p:=pg_temp.reserve(req,repeat('a',64),repeat('b',64));
 IF p IS NULL OR p->>'reservedMicrousd'<>'25000' THEN RAISE EXCEPTION 'no reservation %',p; END IF;
 rid:=(p->>'id')::uuid;
 IF pg_temp.reserve(req,repeat('a',64),repeat('b',64)) IS NOT NULL
 OR pg_temp.reserve(gen_random_uuid(),repeat('1',64),repeat('2',64)) IS NOT NULL THEN RAISE EXCEPTION 'replay or parallel slot'; END IF;
 IF private.net_eu_engine1_ai_claim(rid,repeat('e',64),repeat('c',64)) IS NOT NULL THEN RAISE EXCEPTION 'wrong digest claim'; END IF;
 tok:=private.net_eu_engine1_ai_claim(rid,repeat('a',64),repeat('c',64));
 IF tok IS NULL OR private.net_eu_engine1_ai_claim(rid,repeat('a',64),repeat('c',64)) IS NOT NULL THEN RAISE EXCEPTION 'one use claim'; END IF;
 IF private.net_eu_engine1_ai_record(rid,repeat('a',64),tok,'not_sent',NULL,NULL,NULL,false)
 OR private.net_eu_engine1_ai_record(rid,repeat('a',64),gen_random_uuid(),'response_received','fake',800,100,true) THEN RAISE EXCEPTION 'unsafe settlement'; END IF;
 IF NOT private.net_eu_engine1_ai_record(rid,repeat('a',64),tok,'response_received','gen-first',800,100,true)
 OR NOT private.net_eu_engine1_ai_record(rid,repeat('a',64),tok,'response_received','gen-first',800,100,true)
 OR private.net_eu_engine1_ai_record(rid,repeat('a',64),tok,'response_received','different',800,100,true) THEN RAISE EXCEPTION 'receipt replay'; END IF;
 IF pg_temp.reserve(gen_random_uuid(),repeat('1',64),repeat('2',64)) IS NOT NULL THEN RAISE EXCEPTION 'receipt refunded before actual cost'; END IF;
 IF private.net_eu_engine1_ai_reconcile(rid,'wrong',repeat('c',64),0.00123456789,repeat('e',64))
 OR private.net_eu_engine1_ai_reconcile(rid,'gen-first',repeat('f',64),0.00123456789,repeat('e',64))
 OR private.net_eu_engine1_ai_reconcile(rid,'gen-first',repeat('c',64),-0.01,repeat('e',64))
 OR private.net_eu_engine1_ai_reconcile(rid,NULL,repeat('c',64),0,repeat('e',64)) THEN RAISE EXCEPTION 'unverified reconciliation'; END IF;
 IF NOT private.net_eu_engine1_ai_reconcile(rid,'gen-first',repeat('c',64),0.00123456789,repeat('e',64))
 OR NOT private.net_eu_engine1_ai_reconcile(rid,'gen-first',repeat('c',64),0.00123456789,repeat('e',64))
 OR private.net_eu_engine1_ai_reconcile(rid,'gen-first',repeat('c',64),0.002,repeat('e',64))
 THEN RAISE EXCEPTION 'actual charge and exact replay'; END IF;
 IF (SELECT charged_microusd FROM private.net_eu_engine1_ai_reservations WHERE id=rid) IS DISTINCT FROM 1235::bigint
 THEN RAISE EXCEPTION 'rounded charge readback'; END IF;
 IF pg_temp.reserve(req,repeat('1',64),repeat('2',64)) IS NOT NULL
 OR pg_temp.reserve(gen_random_uuid(),repeat('1',64),repeat('b',64)) IS NOT NULL THEN RAISE EXCEPTION 'timestamp-independent duplicate allowed'; END IF;

 -- Revocation between reservation and claim: no send. The slot is counted
 -- for today's attempt cap even if safely settled not_sent.
 p:=pg_temp.reserve(gen_random_uuid(),repeat('3',64),repeat('4',64));rid:=(p->>'id')::uuid;
 UPDATE public.platform_user_roles SET status='revoked',revoked_at=clock_timestamp() WHERE role='platform_superadmin';
 IF private.net_eu_engine1_ai_claim(rid,repeat('3',64),repeat('c',64)) IS NOT NULL THEN RAISE EXCEPTION 'revoked send'; END IF;
 IF NOT private.net_eu_engine1_ai_record(rid,repeat('3',64),NULL,'not_sent',NULL,NULL,NULL,false) THEN RAISE EXCEPTION 'safe cancellation'; END IF;
 UPDATE public.platform_user_roles SET status='active',revoked_at=NULL WHERE role='platform_superadmin';

 -- Pause after committed claim: receive and account, never accept model.
 p:=pg_temp.reserve(gen_random_uuid(),repeat('5',64),repeat('6',64));rid:=(p->>'id')::uuid;
 tok:=private.net_eu_engine1_ai_claim(rid,repeat('5',64),repeat('c',64));
 IF NOT private.net_eu_engine1_ai_pause(1) OR private.net_eu_engine1_ai_pause(1) THEN RAISE EXCEPTION 'pause CAS'; END IF;
 IF private.net_eu_engine1_ai_record(rid,repeat('5',64),tok,'response_received','gen-paused',800,100,true)
 THEN RAISE EXCEPTION 'late paused result accepted'; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_ai_reservations WHERE id=rid AND state='response_received' AND NOT accepted)
 THEN RAISE EXCEPTION 'late paused receipt not retained'; END IF;
 IF pg_temp.authorize(2) THEN RAISE EXCEPTION 'unresolved bypass by new pilot'; END IF;
 IF NOT private.net_eu_engine1_ai_reconcile(rid,'gen-paused',repeat('c',64),0.002,repeat('7',64))
 THEN RAISE EXCEPTION 'paused receipt reconciliation'; END IF;
 IF NOT pg_temp.authorize(2) THEN RAISE EXCEPTION 'new authorization after reconciliation'; END IF;

 -- Expired reservation fixtures preserve timestamp constraints. Recovery
 -- before claim is safe; after claim it must keep the entire reserve held.
 p:=pg_temp.reserve(gen_random_uuid(),repeat('8',64),repeat('9',64));rid:=(p->>'id')::uuid;
 UPDATE private.net_eu_engine1_ai_reservations SET reserved_at=clock_timestamp()-interval '2 minutes',expires_at=clock_timestamp()-interval '1 minute 5 seconds' WHERE id=rid;
 IF private.net_eu_engine1_ai_recover()<>'not_sent' OR private.net_eu_engine1_ai_claim(rid,repeat('8',64),repeat('c',64)) IS NOT NULL THEN RAISE EXCEPTION 'expired preclaim'; END IF;
 p:=pg_temp.reserve(gen_random_uuid(),repeat('a',64),repeat('0',64));rid:=(p->>'id')::uuid;
 tok:=private.net_eu_engine1_ai_claim(rid,repeat('a',64),repeat('c',64));
 UPDATE private.net_eu_engine1_ai_reservations SET reserved_at=clock_timestamp()-interval '2 minutes',expires_at=clock_timestamp()-interval '1 minute 5 seconds' WHERE id=rid;
 IF private.net_eu_engine1_ai_recover()<>'uncertain' THEN RAISE EXCEPTION 'crashed claim recovery'; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_ai_reservations WHERE id=rid AND state='uncertain')
 OR private.net_eu_engine1_ai_record(rid,repeat('a',64),tok,'not_sent',NULL,NULL,NULL,false) THEN RAISE EXCEPTION 'crashed claim refunded'; END IF;
 IF NOT private.net_eu_engine1_ai_reconcile(rid,'gen-recovered',repeat('c',64),0.001,repeat('e',64)) THEN RAISE EXCEPTION 'recovered actual cost'; END IF;
 IF pg_temp.reserve(gen_random_uuid(),repeat('e',64),repeat('f',64)) IS NOT NULL THEN RAISE EXCEPTION 'daily cap reset by new trial'; END IF;
 IF (SELECT count(*) FROM private.net_eu_engine1_ai_reservations)<>5 OR (SELECT count(*) FROM private.net_eu_engine1_ai_policy_events)<>3
 OR (SELECT sum(charged_microusd) FROM private.net_eu_engine1_ai_reservations)<>4235 THEN RAISE EXCEPTION 'ledger count'; END IF;
 RAISE NOTICE 'EU_G2B_SQL_FLOW_PASS: default off, owner/target/CAS, replay, one-use, revocation, pause, recovery, actual cost and day cap across trials';
END; $flow$;
-- Keep an authentic aggregate for the UI test, before resetting only the
-- disposable tables for further boundary/concurrency acceptance.
BEGIN READ ONLY;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
DO $$ DECLARE s jsonb; BEGIN
 s:=public.net_eu_engine1_owner_ai_budget();
 IF s->>'state'<>'exhausted' OR s->>'daily_attempts'<>'5' OR s->>'month_confirmed_microusd'<>'4235' OR s->>'unresolved'<>'0'
 THEN RAISE EXCEPTION 'aggregate incorrect %',s; END IF;
END $$;
ROLLBACK;
-- Separate mathematical boundary fixture: seed historical reconciled rows
-- directly in the disposable DB (not a claim that this history occurred).
BEGIN;
TRUNCATE private.net_eu_engine1_ai_reservations;
DO $bounds$
DECLARE trial uuid; t timestamptz; d date; m date; rid uuid; p jsonb;
BEGIN
 SELECT active_trial INTO trial FROM private.net_eu_engine1_ai_policy WHERE singleton;
 t:=clock_timestamp();d:=(t AT TIME ZONE 'UTC')::date;m:=date_trunc('month',t AT TIME ZONE 'UTC')::date;
 -- A historical 4.99 USD charge is a synthetic bound fixture; normal
 -- overrun reconciliation would already latch admission off.
 INSERT INTO private.net_eu_engine1_ai_reservations(request_id,trial_id,digest,semantic_digest,reserved_at,expires_at,utc_day,utc_month,state,
 claim_token,claimed_at,receipt_at,receipt,generation_id,actual_cost_usd,reconciliation_sha,reconciled_at)
 VALUES(gen_random_uuid(),trial,repeat('a',64),repeat('a',64),t-interval '2 minutes',t-interval '70 seconds',d,m,'reconciled',
 gen_random_uuid(),t-interval '2 minutes',t-interval '70 seconds','{"outcome":"response_received"}','synthetic-bound',4.99,repeat('e',64),t);
 IF pg_temp.reserve(gen_random_uuid(),repeat('3',64),repeat('4',64)) IS NOT NULL THEN RAISE EXCEPTION 'monetary cap'; END IF;
 RAISE NOTICE 'EU_G2B_SQL_BOUNDS_PASS: monthly/trial admission includes settled cost plus next reserve';
END; $bounds$;
ROLLBACK;
BEGIN;
TRUNCATE private.net_eu_engine1_ai_reservations;
DO $overrun$
DECLARE p jsonb; rid uuid; tok uuid;
BEGIN
 p:=pg_temp.reserve(gen_random_uuid(),repeat('a',64),repeat('b',64));rid:=(p->>'id')::uuid;
 tok:=private.net_eu_engine1_ai_claim(rid,repeat('a',64),repeat('c',64));
 IF NOT private.net_eu_engine1_ai_record(rid,repeat('a',64),tok,'response_received','gen-overrun',800,100,false)
 THEN RAISE EXCEPTION 'overrun response missing'; END IF;
 IF NOT private.net_eu_engine1_ai_reconcile(rid,'gen-overrun',repeat('c',64),0.030001,repeat('e',64))
 THEN RAISE EXCEPTION 'overrun reconciliation missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_ai_policy WHERE overrun AND NOT enabled)
 OR (SELECT charged_microusd FROM private.net_eu_engine1_ai_reservations WHERE id=rid) IS DISTINCT FROM 30001::bigint
 OR pg_temp.authorize(4) OR pg_temp.reserve(gen_random_uuid(),repeat('3',64),repeat('4',64)) IS NOT NULL
 THEN RAISE EXCEPTION 'overrun not recorded and latched'; END IF;
 RAISE NOTICE 'EU_G2B_SQL_OVERRUN_PASS: record actual above reserve, disable and latch';
END; $overrun$;
ROLLBACK;
-- Prepare independent bridge/concurrency fixture: real policy remains
-- authorized, all previous disposable reservation rows cleared.
TRUNCATE private.net_eu_engine1_ai_reservations;
