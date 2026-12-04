-- C1 acceptance must execute first in the SAME disposable psql session.
-- Reuse its temporary manifest builders, not hand-inserted queue pointers.
DO $test$
DECLARE r jsonb; t uuid; ro_token uuid; de_token uuid; old_token uuid; n integer;
  role_name text; bad boolean; report jsonb; later text:='2026-12-01.0';
BEGIN
  FOR role_name IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
    IF has_table_privilege(role_name,'private.net_eu_engine1_route_jobs','SELECT')
       OR has_table_privilege(role_name,'private.net_eu_engine1_route_policy','UPDATE')
       OR has_table_privilege(role_name,'private.net_eu_engine1_route_attempts','INSERT')
       OR has_function_privilege(role_name,'private.net_eu_engine1_route_claim(text,integer)','EXECUTE')
       OR has_function_privilege(role_name,'private.net_eu_engine1_route_validate(uuid)','EXECUTE')
       OR has_function_privilege(role_name,'private.net_eu_engine1_route_retry(uuid)','EXECUTE') THEN
      RAISE EXCEPTION 'routing ACL regression %',role_name;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM pg_class WHERE oid IN (
    'private.net_eu_engine1_route_policy'::regclass,'private.net_eu_engine1_route_markets'::regclass,
    'private.net_eu_engine1_route_jobs'::regclass,'private.net_eu_engine1_route_attempts'::regclass)
    AND relrowsecurity)<>4 THEN RAISE EXCEPTION 'routing RLS missing'; END IF;
  UPDATE private.net_eu_engine1_policy SET expires_at=clock_timestamp()+interval '1 hour',daily_candidate_cap=100;
  PERFORM private.net_eu_engine1_stage_window(pg_temp.eu_report(jsonb_build_array(
    pg_temp.eu_pointer('route-a.ro',101,'RO',0,later),pg_temp.eu_pointer('route-b.ro',102,'RO',0,later),
    pg_temp.eu_pointer('route-c.ro',103,'RO',0,later)),'RO',0,later),true);
  PERFORM private.net_eu_engine1_stage_window(pg_temp.eu_report(jsonb_build_array(
    pg_temp.eu_pointer('route-a.de',201,'DE',0,later),pg_temp.eu_pointer('route-b.de',202,'DE',0,later),
    pg_temp.eu_pointer('route-c.de',203,'DE',0,later)),'DE',0,later),true);
  BEGIN
    PERFORM private.net_eu_engine1_route_claim('RO',1);
    RAISE EXCEPTION 'default enabled';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='default enabled' OR SQLERRM NOT LIKE '%disabled or expired%' THEN RAISE; END IF;
  END;
  UPDATE private.net_eu_engine1_route_policy SET enabled=true,daily_cap=3,expires_at=clock_timestamp()+interval '1 hour';
  UPDATE private.net_eu_engine1_route_markets SET enabled=true,daily_cap=2,max_inflight=1 WHERE country='RO';
  UPDATE private.net_eu_engine1_route_markets SET enabled=true,daily_cap=3,max_inflight=1 WHERE country='DE';
  INSERT INTO public.network_netfast3_suppressed_domains VALUES('route-a.ro');
  r:=private.net_eu_engine1_route_claim('RO',50);
  IF jsonb_array_length(r->'leases')<>1 OR r#>>'{leases,0,domain}'<>'route-b.ro'
     OR (r->>'held')::int<>1 OR r#>>'{leases,0,adapter}'<>'ro_first_party' THEN
     RAISE EXCEPTION 'claim/rights hold %',r; END IF;
  t:=(r#>>'{leases,0,token}')::uuid; old_token:=t;
  IF jsonb_array_length(private.net_eu_engine1_route_claim('RO',1)->'leases')<>0 THEN
    RAISE EXCEPTION 'inflight limit bypass'; END IF;
  r:=private.net_eu_engine1_route_validate(t);
  IF r->>'status'<>'validated_only' OR r#>>'{pointer,domain}'<>'route-b.ro'
    OR r#>>'{pointer,source_release}'<>later OR (r->>'published')::int<>0 THEN
    RAISE EXCEPTION 'manifest not validated %',r; END IF;
  IF private.net_eu_engine1_route_retry(t)->>'status'<>'retry' THEN RAISE EXCEPTION 'retry missing'; END IF;
  BEGIN
    PERFORM private.net_eu_engine1_route_validate(old_token);
    RAISE EXCEPTION 'stale token accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM='stale token accepted' THEN RAISE; END IF; END;
  r:=private.net_eu_engine1_route_claim('RO',1);
  IF r#>>'{leases,0,domain}'<>'route-c.ro' THEN RAISE EXCEPTION 'backoff ignored %',r; END IF;
  ro_token:=(r#>>'{leases,0,token}')::uuid;
  r:=private.net_eu_engine1_route_claim('DE',50);
  IF jsonb_array_length(r->'leases')<>1 OR r#>>'{leases,0,adapter}'<>'de_first_party' THEN
    RAISE EXCEPTION 'DE lease %',r; END IF;
  de_token:=(r#>>'{leases,0,token}')::uuid;
  -- New C1 evidence contradicts an already reserved pointer.
  report:=pg_temp.eu_report('[]'::jsonb,'RO',1,later,jsonb_build_array(
    pg_temp.eu_pointer('route-c.ro',103,'RO',1,later),pg_temp.eu_pointer('route-c.ro',130,'RO',1,later)));
  PERFORM private.net_eu_engine1_stage_window(report,true);
  IF private.net_eu_engine1_route_validate(ro_token)->>'status'<>'held' THEN
    RAISE EXCEPTION 'C1 hold failed to invalidate lease'; END IF;
  UPDATE private.net_eu_engine1_route_jobs SET lease_expires_at=clock_timestamp()-interval '1 sec' WHERE token=de_token;
  IF jsonb_array_length(private.net_eu_engine1_route_claim('DE',1)->'leases')<>0 THEN
    RAISE EXCEPTION 'global cap bypass'; END IF;
  IF NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_route_attempts WHERE token=de_token AND outcome='lease_expired')
    OR NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_route_attempts WHERE token=ro_token AND outcome='held')
    THEN RAISE EXCEPTION 'recovery ledger not persisted'; END IF;
  UPDATE private.net_eu_engine1_route_policy SET daily_cap=20;
  -- National cap remains enforced independently of global capacity.
  UPDATE private.net_eu_engine1_route_jobs SET due_at=clock_timestamp()-interval '1 sec' WHERE domain='route-b.ro';
  IF jsonb_array_length(private.net_eu_engine1_route_claim('RO',1)->'leases')<>0 THEN
    RAISE EXCEPTION 'country cap bypass'; END IF;
  UPDATE private.net_eu_engine1_route_markets SET daily_cap=10,max_inflight=2 WHERE country='RO';
  FOR n IN 2..4 LOOP
    r:=private.net_eu_engine1_route_claim('RO',1);
    IF r#>>'{leases,0,domain}'<>'route-b.ro' THEN RAISE EXCEPTION 'retry not due %',r; END IF;
    t:=(r#>>'{leases,0,token}')::uuid;
    IF t=old_token THEN RAISE EXCEPTION 'lease token reused'; END IF;
    r:=private.net_eu_engine1_route_retry(t);
    IF r->>'status'<>(CASE WHEN n=4 THEN 'exhausted' ELSE 'retry' END) THEN
      RAISE EXCEPTION 'retry bound %',r; END IF;
    UPDATE private.net_eu_engine1_route_jobs SET due_at=clock_timestamp()-interval '1 sec' WHERE domain='route-b.ro';
  END LOOP;
  IF jsonb_array_length(private.net_eu_engine1_route_claim('RO',1)->'leases')<>0 THEN
    RAISE EXCEPTION 'exhausted claimable'; END IF;
  UPDATE private.net_eu_engine1_route_markets SET enabled=false WHERE country='DE';
  BEGIN
    PERFORM private.net_eu_engine1_route_claim('DE',1);
    RAISE EXCEPTION 'market off ignored';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM='market off ignored' THEN RAISE; END IF; END;
  UPDATE private.net_eu_engine1_route_markets SET enabled=true WHERE country='DE';
  UPDATE private.net_eu_engine1_route_policy SET expires_at=clock_timestamp()-interval '1 sec';
  BEGIN
    PERFORM private.net_eu_engine1_route_claim('DE',1);
    RAISE EXCEPTION 'expiry ignored';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM='expiry ignored' THEN RAISE; END IF; END;
  IF (SELECT count(*) FROM public.network_companies)<>3 OR EXISTS(SELECT 1 FROM private.net_de_overture_leads)
     OR (SELECT count(*) FROM private.net_eu_engine1_route_attempts)<>6 THEN
     RAISE EXCEPTION 'unexpected canonical or attempt side effect'; END IF;
  RAISE NOTICE 'EU_C2_PASS: default-off, ACL/RLS, bounded markets/global/inflight, suppression, provenance, stale token, C1 conflict, expiry, retry/exhaustion, zero national writes';
  -- Independent concurrent test: one global slot, fresh RO and DE candidates.
  PERFORM private.net_eu_engine1_stage_window(pg_temp.eu_report(jsonb_build_array(
    pg_temp.eu_pointer('route-concurrent.ro',301,'RO',2,later)),'RO',2,later),true);
  UPDATE private.net_eu_engine1_route_policy SET daily_cap=7,expires_at=clock_timestamp()+interval '1 hour';
END;
$test$;
