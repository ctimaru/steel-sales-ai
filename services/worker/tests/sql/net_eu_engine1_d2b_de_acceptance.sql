-- Run after the real C1/C2/D2A migrations and acceptance in one PG17 session.
-- Failure injection is confined to disposable test DB: prove that failure
-- after native lead insertion rolls back the native lead AND EU settlement.
CREATE FUNCTION private.eu_d2b_test_fail_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.domain='d2b-rollback.de' THEN RAISE EXCEPTION 'synthetic receipt failure'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER d2b_test_fail_receipt BEFORE INSERT ON private.net_eu_engine1_de_handoffs
 FOR EACH ROW EXECUTE FUNCTION private.eu_d2b_test_fail_receipt();

DO $test$
DECLARE p jsonb; b jsonb; failp jsonb; r jsonb; bundle jsonb; result jsonb;
 ta uuid; tb uuid; tf uuid; native_a uuid; native_legacy uuid; role_name text;
 rel text:='2026-12-01.0';
BEGIN
 FOR role_name IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
   IF has_table_privilege(role_name,'private.net_eu_engine1_de_handoffs','SELECT,INSERT,UPDATE')
      OR has_table_privilege(role_name,'private.net_eu_engine1_de_handoff_policy','UPDATE')
      OR has_function_privilege(role_name,'private.net_eu_engine1_handoff_de(uuid)','EXECUTE') THEN
      RAISE EXCEPTION 'D2B: ACL regression';
   END IF;
 END LOOP;
 IF (SELECT count(*) FROM pg_class WHERE oid IN ('private.net_eu_engine1_de_handoff_policy'::regclass,
   'private.net_eu_engine1_de_handoffs'::regclass) AND relrowsecurity)<>2 THEN RAISE EXCEPTION 'D2B: RLS missing'; END IF;

 UPDATE private.net_eu_engine1_policy SET expires_at=clock_timestamp()+interval '1 hour',daily_candidate_cap=500;
 UPDATE private.net_eu_engine1_route_policy SET expires_at=clock_timestamp()+interval '1 hour',daily_cap=50;
 UPDATE private.net_eu_engine1_route_markets SET daily_cap=20,max_inflight=10 WHERE country='DE';
 p:=pg_temp.eu_pointer('d2b-a.de',701,'DE',1,rel);
 b:=pg_temp.eu_pointer('d2b-b.de',702,'DE',1,rel);
 failp:=pg_temp.eu_pointer('d2b-rollback.de',703,'DE',1,rel);
 r:=pg_temp.eu_report(jsonb_build_array(p,b,failp),'DE',1,rel);
 bundle:=pg_temp.eu_bundle(r,jsonb_build_array(pg_temp.eu_prepared(p,pg_temp.eu_native(p)),
   pg_temp.eu_prepared(b,pg_temp.eu_native(b)),pg_temp.eu_prepared(failp,pg_temp.eu_native(failp))));
 PERFORM private.net_eu_engine1_stage_adapter_window(bundle,true);
 result:=private.net_eu_engine1_route_claim('DE',10);
 IF jsonb_array_length(result->'leases')<>3 THEN RAISE EXCEPTION 'D2B: claim failed %',result; END IF;
 SELECT (v->>'token')::uuid INTO STRICT ta FROM jsonb_array_elements(result->'leases') v WHERE v->>'domain'='d2b-a.de';
 SELECT (v->>'token')::uuid INTO STRICT tb FROM jsonb_array_elements(result->'leases') v WHERE v->>'domain'='d2b-b.de';
 SELECT (v->>'token')::uuid INTO STRICT tf FROM jsonb_array_elements(result->'leases') v WHERE v->>'domain'='d2b-rollback.de';

 BEGIN
  PERFORM private.net_eu_engine1_handoff_de(ta);
  RAISE EXCEPTION 'default-off handoff accepted';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM='default-off handoff accepted' OR SQLERRM NOT LIKE '%disabled or expired%' THEN RAISE; END IF;
 END;
 UPDATE private.net_eu_engine1_de_handoff_policy SET enabled=true,expires_at=clock_timestamp()+interval '1 hour',daily_cap=1,backlog_cap=1;
 BEGIN
  PERFORM private.net_eu_engine1_handoff_de(ta);
  RAISE EXCEPTION 'native disabled accepted';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM='native disabled accepted' OR SQLERRM NOT LIKE '%disabled or expired%' THEN RAISE; END IF;
 END;
 UPDATE private.net_de_cycle_policy SET enabled=true,authorized_until=clock_timestamp()+interval '1 hour',daily_cap=50,batch_cap=50;
 result:=private.net_eu_engine1_handoff_de(ta);
 IF result->>'status'<>'handed_off' OR result->>'national_writes'<>'1' OR result->>'published'<>'0'
  OR NOT EXISTS(SELECT 1 FROM private.net_de_overture_leads l WHERE l.canonical_domain='d2b-a.de'
    AND l.gers_id=(p->>'gers_id')::uuid AND l.discovery_longitude=11.1 AND l.discovery_latitude=50.1)
  OR NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_route_jobs WHERE domain='d2b-a.de' AND state='handed_off' AND token IS NULL)
  OR NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_route_attempts WHERE token=ta AND outcome='handed_off' AND finished_at IS NOT NULL)
  THEN RAISE EXCEPTION 'D2B: native handoff/settlement mismatch %',result; END IF;
 IF private.net_eu_engine1_handoff_de(ta)->>'status'<>'already_handed_off'
  OR (SELECT count(*) FROM private.net_eu_engine1_de_handoffs)<>1 THEN RAISE EXCEPTION 'D2B: replay duplicated'; END IF;
 IF private.net_eu_engine1_handoff_de(tb)->>'status'<>'handoff_daily_cap' THEN RAISE EXCEPTION 'D2B: daily cap bypass'; END IF;
 UPDATE private.net_eu_engine1_de_handoff_policy SET daily_cap=10;
 IF private.net_eu_engine1_handoff_de(tb)->>'status'<>'handoff_backlog_cap' THEN RAISE EXCEPTION 'D2B: backlog cap bypass'; END IF;
 UPDATE private.net_eu_engine1_de_handoff_policy SET backlog_cap=20;
 BEGIN
  PERFORM private.net_eu_engine1_handoff_de(tf);
  RAISE EXCEPTION 'synthetic failure ignored';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM IS DISTINCT FROM 'synthetic receipt failure' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.net_de_overture_leads WHERE canonical_domain='d2b-rollback.de')
  OR EXISTS(SELECT 1 FROM private.net_eu_engine1_de_handoffs WHERE token=tf)
  OR NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_route_jobs WHERE token=tf AND state='leased')
  OR NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_route_attempts WHERE token=tf AND outcome='claimed')
  THEN RAISE EXCEPTION 'D2B: atomic rollback failed'; END IF;
 IF private.net_eu_engine1_handoff_de(tb)->>'status'<>'handed_off' THEN RAISE EXCEPTION 'D2B: second handoff failed'; END IF;

 -- Exact self-reobservation must not hold its own native lead.
 p:=p||'{"source_window":2}'::jsonb;
 r:=pg_temp.eu_report(jsonb_build_array(p),'DE',2,rel);
 PERFORM private.net_eu_engine1_stage_adapter_window(pg_temp.eu_bundle(r,jsonb_build_array(pg_temp.eu_prepared(p,pg_temp.eu_native(p)))),true);
 IF NOT private.net_eu_engine1_de_handoff_allowed('d2b-a.de') THEN RAISE EXCEPTION 'D2B: exact repeat held its own lead'; END IF;
 IF jsonb_array_length(private.net_eu_engine1_route_claim('DE',10)->'leases')<>0 THEN RAISE EXCEPTION 'D2B: settled candidate re-claimed'; END IF;

 -- New source conflict blocks B before native crawl, without deleting evidence.
 r:=pg_temp.eu_report('[]'::jsonb,'DE',3,rel,jsonb_build_array(b||'{"source_window":3}'::jsonb,
  pg_temp.eu_pointer('d2b-b.de',704,'DE',3,rel)));
 PERFORM private.net_eu_engine1_stage_adapter_window(pg_temp.eu_bundle(r,'[]'::jsonb),true);
 IF private.net_eu_engine1_de_handoff_allowed('d2b-b.de') THEN RAISE EXCEPTION 'D2B: conflict not held'; END IF;

 -- A pre-existing/native lead does not require an EU receipt.
 result:=private.net_de_overture1_intake(jsonb_build_array(pg_temp.eu_native(pg_temp.eu_pointer('d2b-legacy.de',705,'DE',4,rel))),true);
 IF result->>'new_private_leads'<>'1' THEN RAISE EXCEPTION 'D2B: legacy native intake failed'; END IF;
 result:=private.net_de_cycle_claim(50);
 IF (result->>'claimed')::integer<>2 OR EXISTS(SELECT 1 FROM jsonb_array_elements(result->'items') x WHERE x->>'domain'='d2b-b.de')
  THEN RAISE EXCEPTION 'D2B: native claim conflict or legacy regression %',result; END IF;
 SELECT (v->>'lease_token')::uuid INTO STRICT native_a FROM jsonb_array_elements(result->'items') v WHERE v->>'domain'='d2b-a.de';
 SELECT (v->>'lease_token')::uuid INTO STRICT native_legacy FROM jsonb_array_elements(result->'items') v WHERE v->>'domain'='d2b-legacy.de';
 -- A later opt-out after native claim must prevent retaining supported findings.
 INSERT INTO public.network_netfast3_suppressed_domains VALUES('d2b-a.de');
 result:=private.net_de_cycle_record('d2b-a.de',native_a,'{"outcome":"insufficient_evidence"}'::jsonb);
 IF result->>'state'<>'held' THEN RAISE EXCEPTION 'D2B: native record missed fresh opt-out'; END IF;
 result:=private.net_de_cycle_record('d2b-legacy.de',native_legacy,'{"outcome":"insufficient_evidence"}'::jsonb);
 IF result->>'state'<>'insufficient_evidence' THEN RAISE EXCEPTION 'D2B: native legacy record changed'; END IF;
 IF (SELECT count(*) FROM public.network_companies)<>3
 OR (SELECT count(*) FROM private.net_eu_engine1_de_handoffs)<>2
 OR (SELECT count(*) FROM private.net_de_overture_leads)<>3
 THEN RAISE EXCEPTION 'D2B: unexpected canonical/native writes'; END IF;
 RAISE NOTICE 'EU_D2B_DE_PASS: actual native intake, atomic receipt and settlement, rollback, replay, disabled policies, cap, backlog, self re-observation, conflict and legacy native claim/record; zero publication';
END;
$test$;
DROP TRIGGER d2b_test_fail_receipt ON private.net_eu_engine1_de_handoffs;
DROP FUNCTION private.eu_d2b_test_fail_receipt();
