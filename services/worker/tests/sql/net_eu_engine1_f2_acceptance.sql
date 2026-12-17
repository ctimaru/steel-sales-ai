-- F2 acceptance runs only after F1/E3 disposable fixtures.
CREATE FUNCTION pg_temp.ops_request(s jsonb,op text,c text,v integer,why text DEFAULT 'maintenance')
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('contract','net-eu-owner-operation-v1','request_id',gen_random_uuid(),
  'observed_at',s->'observed_at','token',s->'token','action',op,'country',c,'value',v,'reason',why,'confirmed',true)
$$;
CREATE FUNCTION pg_temp.expect_ops_error(req jsonb,expected text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE got text;
BEGIN
 BEGIN
   PERFORM public.net_eu_engine1_owner_operation(req);
 EXCEPTION WHEN OTHERS THEN
   GET STACKED DIAGNOSTICS got=RETURNED_SQLSTATE;
   IF got=expected THEN RETURN; END IF;
   RAISE;
 END;
 RAISE EXCEPTION 'F2: expected error % but operation succeeded',expected;
END;
$$;

DO $acl$
DECLARE role_name text;
BEGIN
 FOR role_name IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
   IF has_table_privilege(role_name,'private.net_eu_engine1_ops_control','SELECT,INSERT,UPDATE,DELETE')
   OR has_table_privilege(role_name,'private.net_eu_engine1_ops_audit','SELECT,INSERT,UPDATE,DELETE')
   OR has_function_privilege(role_name,'private.net_eu_engine1_ops_state()','EXECUTE')
   OR has_function_privilege(role_name,'private.net_eu_engine1_dispatch_commit(jsonb,boolean)','EXECUTE')
   OR has_function_privilege(role_name,'private.net_eu_engine1_periodic_tick()','EXECUTE')
   THEN RAISE EXCEPTION 'F2: privilege escalation %',role_name; END IF;
   IF role_name<>'authenticated' AND (
     has_function_privilege(role_name,'public.net_eu_engine1_owner_operations()','EXECUTE')
     OR has_function_privilege(role_name,'private.net_eu_engine1_owner_operations()','EXECUTE')
     OR has_function_privilege(role_name,'public.net_eu_engine1_owner_operation(jsonb)','EXECUTE')
     OR has_function_privilege(role_name,'private.net_eu_engine1_owner_operation(jsonb)','EXECUTE'))
   THEN RAISE EXCEPTION 'F2: unexpected operations grant %',role_name; END IF;
 END LOOP;
 IF (SELECT count(*) FROM pg_class WHERE oid IN ('private.net_eu_engine1_ops_control'::regclass,'private.net_eu_engine1_ops_audit'::regclass)
   AND relrowsecurity)<>2 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_ops_audit)
 OR (SELECT revision FROM private.net_eu_engine1_ops_control)<>0
 OR (SELECT cycle_cap FROM private.net_eu_engine1_periodic_policy)<>6
 THEN RAISE EXCEPTION 'F2: installation mutated policy'; END IF;
END;
$acl$;

BEGIN READ ONLY;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','',true);
DO $deny$
BEGIN
 BEGIN
   PERFORM public.net_eu_engine1_owner_operations();
   RAISE EXCEPTION 'F2: missing identity allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM pg_temp.expect_ops_error('{}'::jsonb,'42501');
END;
$deny$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
DO $deny$
BEGIN
 BEGIN
   PERFORM private.net_eu_engine1_owner_operations();
   RAISE EXCEPTION 'F2: nonowner read allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   PERFORM private.net_eu_engine1_owner_operation('{}');
   RAISE EXCEPTION 'F2: direct nonowner write allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM pg_temp.expect_ops_error('{}'::jsonb,'42501');
END;
$deny$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
DO $read$
DECLARE s jsonb;
BEGIN
 s:=public.net_eu_engine1_owner_operations();
 IF s->>'contract'<>'net-eu-owner-operations-v1' OR s->>'revision'<>'0'
 OR s->>'cycle_cap'<>'6' OR jsonb_array_length(s->'history')<>0
 OR s->>'token' !~ '^[a-f0-9]{64}$'
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(s->'markets') m WHERE (m->>'weight_allowed')::boolean)
 OR s::text ~* '(evidence_ref|actor_id|example|command|domain)'
 THEN RAISE EXCEPTION 'F2: initial projection wrong %',s; END IF;
END;
$read$;
ROLLBACK;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',false);
DO $invalid$
DECLARE s jsonb; req jsonb;
BEGIN
 s:=public.net_eu_engine1_owner_operations();
 req:=pg_temp.ops_request(s,'lower_cap',NULL,3);
 PERFORM pg_temp.expect_ops_error(req||'{"confirmed":false}','22023');
 PERFORM pg_temp.expect_ops_error(req||'{"action":"resume"}','22023');
 PERFORM pg_temp.expect_ops_error(req||'{"unknown":true}','22023');
 PERFORM pg_temp.expect_ops_error(req||'{"value":7}','22023');
 PERFORM pg_temp.expect_ops_error(req||'{"value":0}','22023');
 PERFORM pg_temp.expect_ops_error(req||'{"country":"IT"}','22023');
 PERFORM pg_temp.expect_ops_error(req||jsonb_build_object('observed_at',clock_timestamp()-interval '6 minutes'),'40001');
 PERFORM pg_temp.expect_ops_error(pg_temp.ops_request(s,'set_weight','RO',2),'22023');
 PERFORM set_config('eu_f2.pending_request',req::text,false);
END;
$invalid$;
RESET ROLE;

-- An independent operator modifies policy after preview; the prior token
-- must be rejected even though no F2 command has yet been recorded.
UPDATE private.net_eu_engine1_periodic_policy
 SET enabled=true,expires_at=clock_timestamp()+interval '1 hour',consecutive_errors=0;
SET ROLE authenticated;
DO $drift$
BEGIN
 PERFORM pg_temp.expect_ops_error(current_setting('eu_f2.pending_request')::jsonb,'40001');
END;
$drift$;
RESET ROLE;

-- Verify the weight command touches only its intended row and E2 revision.
CREATE TEMP TABLE f2_baseline AS SELECT private.net_eu_engine1_ops_state() AS s,
 (SELECT lock_version FROM private.net_eu_engine1_policy) AS c1_version;
SET ROLE authenticated;
DO $weight$
DECLARE s jsonb; req jsonb; receipt jsonb;
BEGIN
 s:=public.net_eu_engine1_owner_operations();
 IF (SELECT count(*) FROM jsonb_array_elements(s->'markets') m WHERE (m->>'weight_allowed')::boolean)<>2
 THEN RAISE EXCEPTION 'F2: expected attested fixtures'; END IF;
 req:=pg_temp.ops_request(s,'set_weight','DE',3,'balance');
 receipt:=public.net_eu_engine1_owner_operation(req);
 IF receipt->>'status'<>'applied' OR receipt->>'revision'<>'1'
 OR receipt->>'before'<>'1' OR receipt->>'after'<>'3'
 THEN RAISE EXCEPTION 'F2: weight receipt wrong %',receipt; END IF;
 IF public.net_eu_engine1_owner_operation(req)->>'status'<>'replayed'
 THEN RAISE EXCEPTION 'F2: exact replay failed'; END IF;
 PERFORM pg_temp.expect_ops_error(req||'{"value":2}','23505');
 PERFORM pg_temp.expect_ops_error(pg_temp.ops_request(s,'lower_cap',NULL,3),'40001');
END;
$weight$;
RESET ROLE;
DO $check$
DECLARE old jsonb; cur jsonb;
BEGIN
 SELECT s INTO STRICT old FROM f2_baseline;
 cur:=private.net_eu_engine1_ops_state();
 IF (cur#>>'{dispatch,revision}')::bigint<>(old#>>'{dispatch,revision}')::bigint+1
 OR cur->'periodic' IS DISTINCT FROM old->'periodic'
 OR cur->'route' IS DISTINCT FROM old->'route'
 OR cur->'route_markets' IS DISTINCT FROM old->'route_markets'
 OR cur->'ro_native' IS DISTINCT FROM old->'ro_native'
 OR cur->'de_native' IS DISTINCT FROM old->'de_native'
 OR cur->'ro_handoff' IS DISTINCT FROM old->'ro_handoff'
 OR cur->'de_handoff' IS DISTINCT FROM old->'de_handoff'
 OR (cur->'dispatch')-'revision' IS DISTINCT FROM (old->'dispatch')-'revision'
 OR (SELECT lock_version FROM private.net_eu_engine1_policy)<>(SELECT c1_version FROM f2_baseline)
 OR (SELECT weight FROM private.net_eu_engine1_dispatch_markets WHERE country='RO')<>1
 OR (SELECT weight FROM private.net_eu_engine1_dispatch_markets WHERE country='DE')<>3
 THEN RAISE EXCEPTION 'F2: weight touched unauthorized policy'; END IF;
END;
$check$;

-- An audit insert failure rolls back the policy change and revision.
CREATE FUNCTION pg_temp.fail_ops_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'synthetic audit insert failure'; END;
$$;
CREATE TRIGGER f2_fail_audit BEFORE INSERT ON private.net_eu_engine1_ops_audit FOR EACH ROW EXECUTE FUNCTION pg_temp.fail_ops_audit();
SET ROLE authenticated;
DO $rollback$
BEGIN
 PERFORM pg_temp.expect_ops_error(pg_temp.ops_request(public.net_eu_engine1_owner_operations(),'lower_cap',NULL,3),'P0001');
END;
$rollback$;
RESET ROLE;
DROP TRIGGER f2_fail_audit ON private.net_eu_engine1_ops_audit;
DO $verify$
BEGIN
 IF (SELECT cycle_cap FROM private.net_eu_engine1_periodic_policy)<>6
 OR (SELECT revision FROM private.net_eu_engine1_ops_control)<>1
 OR (SELECT count(*) FROM private.net_eu_engine1_ops_audit)<>1
 THEN RAISE EXCEPTION 'F2: audit rollback failed'; END IF;
END;
$verify$;

SET ROLE authenticated;
DO $cap_pause$
DECLARE s jsonb; req jsonb; res jsonb;
BEGIN
 s:=public.net_eu_engine1_owner_operations();
 req:=pg_temp.ops_request(s,'lower_cap',NULL,3,'capacity');
 res:=public.net_eu_engine1_owner_operation(req);
 IF res->>'status'<>'applied' OR res->>'revision'<>'2' OR res->>'before'<>'6' OR res->>'after'<>'3'
 THEN RAISE EXCEPTION 'F2: lower cap receipt wrong %',res; END IF;
 IF public.net_eu_engine1_owner_operation(req)->>'status'<>'replayed' THEN RAISE EXCEPTION 'F2: lower cap replay failed'; END IF;
 PERFORM pg_temp.expect_ops_error(pg_temp.ops_request(s,'pause',NULL,NULL),'40001');
 s:=public.net_eu_engine1_owner_operations();
 req:=pg_temp.ops_request(s,'pause',NULL,NULL,'incident');
 res:=public.net_eu_engine1_owner_operation(req);
 IF res->>'status'<>'applied' OR res->>'revision'<>'3' OR res->'before'<>'true'::jsonb OR res->'after'<>'false'::jsonb
 THEN RAISE EXCEPTION 'F2: pause receipt wrong %',res; END IF;
 s:=public.net_eu_engine1_owner_operations();
 IF s->>'periodic_enabled'<>'false' OR s->>'cycle_cap'<>'3' OR jsonb_array_length(s->'history')<>3
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(s->'markets') m WHERE (m->>'weight_allowed')::boolean)
 OR s#>>'{history,0,action}'<>'pause'
 THEN RAISE EXCEPTION 'F2: operations readback wrong %',s; END IF;
 PERFORM pg_temp.expect_ops_error(pg_temp.ops_request(s,'pause',NULL,NULL),'22023');
 PERFORM pg_temp.expect_ops_error(pg_temp.ops_request(s,'lower_cap',NULL,4),'22023');
 PERFORM set_config('eu_f2.pause_request',req::text,false);
END;
$cap_pause$;
RESET ROLE;
DO $pause_check$
BEGIN
 IF private.net_eu_engine1_periodic_tick()->>'status'<>'disabled'
 OR (SELECT count(*) FROM private.net_eu_engine1_periodic_runs)<>6
 OR (SELECT count(*) FROM private.net_eu_engine1_dispatch_cycles)<>2
 OR (SELECT count(*) FROM public.network_companies)<>6
 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_ops_audit WHERE actor_id<>'00000000-0000-4000-8000-000000000101')
 THEN RAISE EXCEPTION 'F2: paused cycle or audit attribution incorrect'; END IF;
END;
$pause_check$;
UPDATE public.platform_user_roles SET status='revoked',revoked_at=now()
 WHERE user_id='00000000-0000-4000-8000-000000000101';
SET ROLE authenticated;
DO $revoked$
BEGIN
 BEGIN
  PERFORM public.net_eu_engine1_owner_operations();
  RAISE EXCEPTION 'F2: revoked read allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM pg_temp.expect_ops_error(current_setting('eu_f2.pause_request')::jsonb,'42501');
END;
$revoked$;
RESET ROLE;
UPDATE public.platform_user_roles SET status='active',revoked_at=NULL
 WHERE user_id='00000000-0000-4000-8000-000000000101';
DO $final$
BEGIN
 IF (SELECT count(*) FROM private.net_eu_engine1_ops_audit)<>3
 OR (SELECT revision FROM private.net_eu_engine1_ops_control)<>3
 THEN RAISE EXCEPTION 'F2: unexpected write count'; END IF;
 RAISE NOTICE 'EU_F2_SQL_PASS: real owner, denied/revoked/direct calls, stale CAS, bounded weight/cap/pause, exact replay, audit rollback, E2 fencing and no dispatch/publication';
END;
$final$;
