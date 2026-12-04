-- Run after E2 SQL acceptance in disposable PG17. RO shared budget is
-- exhausted and one DE candidate remains. No hosted credentials.
CREATE FUNCTION private.eu_e3_test_fail_de() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'synthetic periodic DE failure';
END;
$$;

DO $test$
DECLARE res jsonb; s jsonb; plan jsonb; role_name text; rev bigint; n integer;
BEGIN
 FOR role_name IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
   IF has_table_privilege(role_name,'private.net_eu_engine1_periodic_policy','SELECT,UPDATE')
      OR has_table_privilege(role_name,'private.net_eu_engine1_periodic_runs','SELECT,INSERT,UPDATE')
      OR has_function_privilege(role_name,'private.net_eu_engine1_periodic_tick()','EXECUTE')
      OR has_function_privilege(role_name,'private.net_eu_engine1_periodic_plan(jsonb,integer,timestamptz)','EXECUTE')
      OR has_function_privilege(role_name,'private.net_eu_engine1_periodic_cron(text,boolean)','EXECUTE')
   THEN RAISE EXCEPTION 'E3: ACL regression %',role_name; END IF;
 END LOOP;
 IF (SELECT count(*) FROM pg_class WHERE oid IN (
   'private.net_eu_engine1_periodic_policy'::regclass,'private.net_eu_engine1_periodic_runs'::regclass)
   AND relrowsecurity)<>2 THEN RAISE EXCEPTION 'E3: RLS missing'; END IF;
 IF private.net_eu_engine1_periodic_tick()->>'status'<>'disabled'
 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_periodic_runs)
 THEN RAISE EXCEPTION 'E3: default-off violation'; END IF;
 -- No extension installation or mock cron tables in CI; the operator
 -- helper must refuse a database without real pg_cron.
 IF to_regclass('cron.job') IS NULL THEN
  BEGIN
   PERFORM private.net_eu_engine1_periodic_cron('schedule',true);
   RAISE EXCEPTION 'E3: missing extension accepted';
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM='E3: missing extension accepted' OR SQLERRM NOT LIKE '%existing pg_cron required%' THEN RAISE; END IF;
  END;
 END IF;
 s:=private.net_eu_engine1_dispatch_snapshot();
 plan:=private.net_eu_engine1_periodic_plan(s,6,clock_timestamp());
 IF plan->'allocations'<>'{"RO":0,"DE":1}'::jsonb OR plan->>'execution_allowed'<>'false'
 THEN RAISE EXCEPTION 'E3: real ledger allocation %',plan; END IF;
 SELECT revision INTO rev FROM private.net_eu_engine1_dispatch_control;
 UPDATE private.net_eu_engine1_periodic_policy SET enabled=true,mode='shadow',expires_at=clock_timestamp()+interval '1 hour';
 res:=private.net_eu_engine1_periodic_tick();
 IF res->>'status'<>'shadow' OR res->>'allocated'<>'1' OR res->>'delivered'<>'0'
 OR (SELECT revision FROM private.net_eu_engine1_dispatch_control)<>rev
 OR (SELECT count(*) FROM private.net_eu_engine1_dispatch_cycles)<>1
 OR (SELECT count(*) FROM private.net_eu_engine1_periodic_runs)<>1
 THEN RAISE EXCEPTION 'E3: shadow wrote dispatch or wrong allocation %',res; END IF;
 IF private.net_eu_engine1_periodic_tick()->>'status'<>'too_soon'
 OR (SELECT count(*) FROM private.net_eu_engine1_periodic_runs)<>1
 THEN RAISE EXCEPTION 'E3: cadence bypass'; END IF;

 -- No real clock waiting: move ONLY disposable scheduler timestamps.
 UPDATE private.net_eu_engine1_periodic_policy SET mode='live',last_started_at=clock_timestamp()-interval '16 minutes';
 EXECUTE 'CREATE TRIGGER eu_e3_test_fail_de BEFORE INSERT ON private.net_eu_engine1_de_handoffs FOR EACH ROW EXECUTE FUNCTION private.eu_e3_test_fail_de()';
 FOR n IN 1..3 LOOP
   res:=private.net_eu_engine1_periodic_tick();
   IF res->>'status'<>'error' OR res->>'delivered'<>'0'
    OR (SELECT consecutive_errors FROM private.net_eu_engine1_periodic_policy)<>n
    OR (SELECT revision FROM private.net_eu_engine1_dispatch_control)<>rev
    OR (SELECT count(*) FROM private.net_eu_engine1_dispatch_cycles)<>1
    OR (SELECT count(*) FROM private.net_eu_engine1_de_handoffs)<>1
    OR EXISTS(SELECT 1 FROM private.net_eu_engine1_route_jobs WHERE state='leased')
    OR EXISTS(SELECT 1 FROM private.net_de_overture_leads WHERE canonical_domain='e2-b.de')
   THEN RAISE EXCEPTION 'E3: failure not atomic or circuit wrong %',res; END IF;
   UPDATE private.net_eu_engine1_periodic_policy SET last_started_at=clock_timestamp()-interval '16 minutes';
 END LOOP;
 IF (SELECT enabled FROM private.net_eu_engine1_periodic_policy) OR res->>'circuit_open'<>'true'
 OR (SELECT count(*) FROM private.net_eu_engine1_periodic_runs WHERE status='error' AND error_code='P0001')<>3
 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_periodic_runs WHERE status='error' AND cycle_id IS NOT NULL)
 THEN RAISE EXCEPTION 'E3: circuit not opened'; END IF;
 IF private.net_eu_engine1_periodic_tick()->>'status' NOT IN ('disabled','circuit_open')
 THEN RAISE EXCEPTION 'E3: circuit reopened itself'; END IF;
 EXECUTE 'DROP TRIGGER eu_e3_test_fail_de ON private.net_eu_engine1_de_handoffs';

 -- Simulated explicit operator reset after investigating failure.
 UPDATE private.net_eu_engine1_periodic_policy SET enabled=true,consecutive_errors=0,last_started_at=clock_timestamp()-interval '16 minutes';
 res:=private.net_eu_engine1_periodic_tick();
 IF res->>'status'<>'settled' OR res->>'delivered'<>'1' OR res->>'published'<>'0'
 OR (SELECT count(*) FROM private.net_eu_engine1_dispatch_cycles)<>2
 OR (SELECT revision FROM private.net_eu_engine1_dispatch_control)<>rev+1
 OR (SELECT count(*) FROM private.net_eu_engine1_periodic_runs WHERE status='settled' AND cycle_id=run_id)<>1
 OR (SELECT count(*) FROM private.net_eu_engine1_de_handoffs)<>2
 OR (SELECT count(*) FROM private.net_eu_engine1_ro_handoffs)<>1
 OR EXISTS(SELECT 1 FROM public.network_companies)
 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_route_jobs WHERE state='leased')
 THEN RAISE EXCEPTION 'E3: live settlement incorrect %',res; END IF;

 UPDATE private.net_eu_engine1_periodic_policy SET last_started_at=clock_timestamp()-interval '16 minutes';
 res:=private.net_eu_engine1_periodic_tick();
 IF res->>'status'<>'no_capacity' OR res->>'allocated'<>'0' OR res->>'delivered'<>'0'
 OR (SELECT count(*) FROM private.net_eu_engine1_dispatch_cycles)<>2
 THEN RAISE EXCEPTION 'E3: empty cycle wrote dispatch'; END IF;
 UPDATE private.net_eu_engine1_periodic_policy SET expires_at=clock_timestamp()-interval '1 minute';
 IF private.net_eu_engine1_periodic_tick()->>'status'<>'disabled'
 OR (SELECT count(*) FROM private.net_eu_engine1_periodic_runs)<>6
 THEN RAISE EXCEPTION 'E3: expiry bypass'; END IF;
 RAISE NOTICE 'EU_E3_SQL_PASS: default-off, read-only shadow, cadence, real E2 live settlement, atomic fault rollback, circuit breaker, expiry and ACL; no cron registration or publication';
END;
$test$;
DROP FUNCTION private.eu_e3_test_fail_de();
