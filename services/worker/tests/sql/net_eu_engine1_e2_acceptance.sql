-- Run after all native and European migrations and D2B RO helper builders
-- in the same disposable PG17 session. No hosted access.
CREATE FUNCTION pg_temp.dispatch_request(s jsonb,ro integer,de integer,id uuid DEFAULT gen_random_uuid())
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('contract','net-eu-dispatch-request-v1','cycle_id',id,
   'observed_at',s->'observed_at','fingerprint',s->'fingerprint',
   'allocations',jsonb_build_object('RO',ro,'DE',de),'next_country','DE')
$$;
CREATE FUNCTION pg_temp.market(s jsonb,c text) RETURNS jsonb LANGUAGE sql AS $$
 SELECT value FROM jsonb_array_elements(s#>'{state,markets}') WHERE value->>'country'=c
$$;
CREATE FUNCTION private.eu_e2_test_fail_de() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'synthetic E2 DE receipt failure';
END;
$$;
CREATE TRIGGER eu_e2_test_fail_de BEFORE INSERT ON private.net_eu_engine1_de_handoffs
 FOR EACH ROW EXECUTE FUNCTION private.eu_e2_test_fail_de();

DO $test$
DECLARE p jsonb; p2 jsonb; r jsonb; s jsonb; req jsonb; res jsonb; fresh jsonb;
 c text; role_name text; rev bigint; version_before bigint;
 rel text:='2026-12-01.0';
BEGIN
 FOR role_name IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
   IF has_table_privilege(role_name,'private.net_eu_engine1_dispatch_control','SELECT,UPDATE')
      OR has_table_privilege(role_name,'private.net_eu_engine1_dispatch_markets','SELECT,UPDATE')
      OR has_table_privilege(role_name,'private.net_eu_engine1_dispatch_cycles','SELECT,INSERT,UPDATE')
      OR has_function_privilege(role_name,'private.net_eu_engine1_dispatch_snapshot()','EXECUTE')
      OR has_function_privilege(role_name,'private.net_eu_engine1_dispatch_commit(jsonb,boolean)','EXECUTE')
   THEN RAISE EXCEPTION 'E2: ACL regression %',role_name; END IF;
 END LOOP;
 IF (SELECT count(*) FROM pg_class WHERE oid IN (
   'private.net_eu_engine1_dispatch_control'::regclass,'private.net_eu_engine1_dispatch_markets'::regclass,
   'private.net_eu_engine1_dispatch_cycles'::regclass) AND relrowsecurity)<>3
 THEN RAISE EXCEPTION 'E2: RLS missing'; END IF;
 s:=private.net_eu_engine1_dispatch_snapshot();
 IF s#>>'{state,global_capacity,enabled}'<>'false'
   OR s#>>'{state,global_capacity,route_remaining}'<>'0'
   OR pg_temp.market(s,'RO')->>'activation_ready'<>'false'
   OR pg_temp.market(s,'DE')->>'activation_ready'<>'false'
   OR jsonb_array_length(s#>'{state,markets}')<>2
 THEN RAISE EXCEPTION 'E2: default-off snapshot incorrect %',s; END IF;
 UPDATE private.net_eu_engine1_policy SET intake_enabled=true,expires_at=clock_timestamp()+interval '1 hour',daily_candidate_cap=500;
 UPDATE private.net_eu_engine1_route_policy SET enabled=true,expires_at=clock_timestamp()+interval '1 hour',daily_cap=20;
 UPDATE private.net_eu_engine1_route_markets SET enabled=true,daily_cap=10,max_inflight=10;
 UPDATE private.net_eu_engine1_ro_handoff_policy SET enabled=true,expires_at=clock_timestamp()+interval '1 hour',daily_cap=10,backlog_cap=20;
 UPDATE private.net_eu_engine1_de_handoff_policy SET enabled=true,expires_at=clock_timestamp()+interval '1 hour',daily_cap=10,backlog_cap=20;
 UPDATE private.net_ro_auto1_policy SET enabled=true,refill_enabled=true,valid_until=clock_timestamp()+interval '1 hour',daily_crawl_cap=20;
 UPDATE private.net_de_cycle_policy SET enabled=true,authorized_until=clock_timestamp()+interval '1 hour',daily_cap=20,batch_cap=10;
 FOREACH c IN ARRAY ARRAY['RO','DE'] LOOP
   p:=pg_temp.eu_pointer('e2-a.'||lower(c),CASE c WHEN 'RO' THEN 901 ELSE 911 END,c,0,rel);
   p2:=pg_temp.eu_pointer('e2-b.'||lower(c),CASE c WHEN 'RO' THEN 902 ELSE 912 END,c,0,rel);
   r:=pg_temp.eu_report(jsonb_build_array(p,p2),c,0,rel);
   PERFORM private.net_eu_engine1_stage_adapter_window(pg_temp.eu_bundle(r,
     jsonb_build_array(pg_temp.eu_prepared(p,pg_temp.eu_native(p)),pg_temp.eu_prepared(p2,pg_temp.eu_native(p2)))),true);
 END LOOP;
 -- Direct C1 pointer lacks adapter evidence; must not inflate ready count.
 p:=pg_temp.eu_pointer('e2-legacy.ro',903,'RO',1,rel);
 PERFORM private.net_eu_engine1_stage_window(pg_temp.eu_report(jsonb_build_array(p),'RO',1,rel),true);
 SELECT lock_version INTO version_before FROM private.net_eu_engine1_policy;
 s:=private.net_eu_engine1_dispatch_snapshot();
 fresh:=private.net_eu_engine1_dispatch_snapshot();
 IF s->>'fingerprint' IS DISTINCT FROM fresh->>'fingerprint'
    OR (SELECT lock_version FROM private.net_eu_engine1_policy)<>version_before
    OR pg_temp.market(s,'RO')->>'ready_count'<>'2' OR pg_temp.market(s,'DE')->>'ready_count'<>'2'
    OR pg_temp.market(s,'RO')->>'shared_intake_remaining'<>'5000'
    OR pg_temp.market(s,'DE')->>'shared_intake_remaining'<>'10'
 THEN RAISE EXCEPTION 'E2: structural readiness or read-only snapshot regression %',s; END IF;
 BEGIN
   PERFORM private.net_eu_engine1_dispatch_commit(pg_temp.dispatch_request(s,1,1),true);
   RAISE EXCEPTION 'disabled coordinator accepted';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM='disabled coordinator accepted' OR SQLERRM NOT LIKE '%global disabled%' THEN RAISE; END IF;
 END;
 UPDATE private.net_eu_engine1_dispatch_control SET enabled=true,expires_at=clock_timestamp()+interval '1 hour';
 s:=private.net_eu_engine1_dispatch_snapshot();
 BEGIN
   PERFORM private.net_eu_engine1_dispatch_commit(pg_temp.dispatch_request(s,1,1),true);
   RAISE EXCEPTION 'missing canary accepted';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM='missing canary accepted' OR SQLERRM NOT LIKE '%market not ready%' THEN RAISE; END IF;
 END;
 UPDATE private.net_eu_engine1_dispatch_markets SET verified_at=clock_timestamp()-interval '1 minute',
   verified_until=clock_timestamp()+interval '30 minutes',evidence_ref='Synthetic independently verified canary fixture';
 s:=private.net_eu_engine1_dispatch_snapshot();
 req:=pg_temp.dispatch_request(s,1,1);
 BEGIN
   PERFORM private.net_eu_engine1_dispatch_commit(req,false);
   RAISE EXCEPTION 'implicit commit accepted';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM='implicit commit accepted' OR SQLERRM NOT LIKE '%explicit valid request%' THEN RAISE; END IF;
 END;
 BEGIN
   PERFORM private.net_eu_engine1_dispatch_commit(req||jsonb_build_object('observed_at',clock_timestamp()-interval '6 minutes'),true);
   RAISE EXCEPTION 'stale snapshot accepted';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM='stale snapshot accepted' OR SQLERRM NOT LIKE '%stale or future%' THEN RAISE; END IF;
 END;
 BEGIN
   PERFORM private.net_eu_engine1_dispatch_commit(pg_temp.dispatch_request(s,3,1),true);
   RAISE EXCEPTION 'market capacity bypass';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM='market capacity bypass' OR SQLERRM NOT LIKE '%market capacity exceeded%' THEN RAISE; END IF;
 END;
 UPDATE private.net_eu_engine1_route_policy SET daily_cap=19;
 BEGIN
   PERFORM private.net_eu_engine1_dispatch_commit(req,true);
   RAISE EXCEPTION 'changed ledger accepted';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM='changed ledger accepted' OR SQLERRM NOT LIKE '%ledger or policy drift%' THEN RAISE; END IF;
 END;
 UPDATE private.net_eu_engine1_route_policy SET daily_cap=20;
 s:=private.net_eu_engine1_dispatch_snapshot(); req:=pg_temp.dispatch_request(s,1,1);
 -- Inject DE failure after the RO handoff was attempted. Entire cycle must
 -- roll back BOTH national writes, all reservations, attempts and cursor.
 BEGIN
   PERFORM private.net_eu_engine1_dispatch_commit(req,true);
   RAISE EXCEPTION 'synthetic failure ignored';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM IS DISTINCT FROM 'synthetic E2 DE receipt failure' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.net_eu_engine1_route_jobs)
 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_route_attempts)
 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_ro_handoffs)
 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_de_handoffs)
 OR EXISTS(SELECT 1 FROM private.net_ro_overture_leads)
 OR EXISTS(SELECT 1 FROM private.net_de_overture_leads)
 OR EXISTS(SELECT 1 FROM private.network_web_research_seeds)
 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_dispatch_cycles)
 OR (SELECT revision FROM private.net_eu_engine1_dispatch_control)<>0
 THEN RAISE EXCEPTION 'E2: cross-market atomic rollback failed'; END IF;
 EXECUTE 'DROP TRIGGER eu_e2_test_fail_de ON private.net_eu_engine1_de_handoffs';
 res:=private.net_eu_engine1_dispatch_commit(req,true);
 IF res->>'status'<>'settled' OR res->>'delivered'<>'2' OR res->>'published'<>'0'
 OR res#>>'{markets,RO,delivered}'<>'1' OR res#>>'{markets,DE,delivered}'<>'1'
 OR (SELECT count(*) FROM private.net_eu_engine1_dispatch_cycles)<>1
 OR (SELECT revision FROM private.net_eu_engine1_dispatch_control)<>1
 OR (SELECT next_country FROM private.net_eu_engine1_dispatch_control)<>'DE'
 OR (SELECT count(*) FROM private.net_eu_engine1_route_jobs WHERE state='handed_off')<>2
 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_route_jobs WHERE state='leased')
 OR EXISTS(SELECT 1 FROM public.network_companies)
 THEN RAISE EXCEPTION 'E2: cross-market settlement incorrect %',res; END IF;
 IF private.net_eu_engine1_dispatch_commit(req,true) IS DISTINCT FROM res
 OR (SELECT revision FROM private.net_eu_engine1_dispatch_control)<>1
 THEN RAISE EXCEPTION 'E2: cycle replay duplicated'; END IF;
 BEGIN
   PERFORM private.net_eu_engine1_dispatch_commit(req||'{"next_country":"RO"}'::jsonb,true);
   RAISE EXCEPTION 'conflicting cycle accepted';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM='conflicting cycle accepted' OR SQLERRM NOT LIKE '%conflicting cycle replay%' THEN RAISE; END IF;
 END;
 BEGIN
   PERFORM private.net_eu_engine1_dispatch_commit(pg_temp.dispatch_request(s,1,1),true);
   RAISE EXCEPTION 'previous snapshot reused';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM='previous snapshot reused' OR SQLERRM NOT LIKE '%ledger or policy drift%' THEN RAISE; END IF;
 END;
 fresh:=private.net_eu_engine1_dispatch_snapshot();
 IF fresh#>>'{state,global_capacity,route_remaining}'<>'18'
 OR pg_temp.market(fresh,'RO')->>'ready_count'<>'1'
 OR pg_temp.market(fresh,'DE')->>'ready_count'<>'1'
 OR pg_temp.market(fresh,'RO')->>'native_backlog'<>'1'
 OR pg_temp.market(fresh,'DE')->>'native_backlog'<>'1'
 OR pg_temp.market(fresh,'RO')->>'route_remaining'<>'9'
 OR pg_temp.market(fresh,'DE')->>'handoff_remaining'<>'9'
 THEN RAISE EXCEPTION 'E2: ledger counters not updated %',fresh; END IF;
 -- Native RO refill has consumed 4999 today; one EU receipt completes
 -- the shared 5000 cap. No cursor change by EU itself.
 INSERT INTO private.net_ro_auto1_feed_pages(dataset_release,scan_page,observed,received,new_leads,new_seeds)
 SELECT rel,g,n,n,0,0 FROM (VALUES(0,1280),(1,1280),(2,1280),(3,1159)) x(g,n);
 IF pg_temp.market(private.net_eu_engine1_dispatch_snapshot(),'RO')->>'shared_intake_remaining'<>'0'
 THEN RAISE EXCEPTION 'E2: shared quota not read from native ledger'; END IF;
 res:=private.net_de_cycle_claim(1);
 IF res->>'claimed'<>'1' OR pg_temp.market(private.net_eu_engine1_dispatch_snapshot(),'DE')->>'native_crawl_remaining'<>'19'
 THEN RAISE EXCEPTION 'E2: native crawl count not read from actual ledger %',res; END IF;
 RAISE NOTICE 'EU_E2_SQL_PASS: real ledger metrics, default-off, ACL/RLS, stale and changed snapshot, hard caps, two-market atomic rollback and settlement, replay, cursor, native quota, zero publication';
END;
$test$;
DROP FUNCTION private.eu_e2_test_fail_de();

-- Prove the snapshot works in an actual read-only transaction, then test
-- the existing native RO worker separately from the maintenance role.
BEGIN READ ONLY;
SELECT private.net_eu_engine1_dispatch_snapshot()->>'contract';
ROLLBACK;
SET ROLE service_role;
SELECT public.net_ro_auto1_cycle('claim','{"limit":1}'::jsonb)->>'status';
RESET ROLE;
DO $native$
BEGIN
 IF pg_temp.market(private.net_eu_engine1_dispatch_snapshot(),'RO')->>'native_crawl_remaining'<>'19'
 THEN RAISE EXCEPTION 'E2: RO native crawl counter mismatch'; END IF;
END;
$native$;
-- Remaining state is deliberately left for the Python E1 -> SQL bridge
-- acceptance: RO shared intake exhausted; exactly one DE candidate ready.
