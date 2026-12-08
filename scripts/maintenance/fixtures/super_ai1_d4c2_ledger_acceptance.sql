-- Only a disposable PostgreSQL fixture. Never execute against a hosted DB.
BEGIN;
DO $$
DECLARE
 org uuid:='00000000-0000-4000-8000-000000000001'; actor uuid:='00000000-0000-4000-8000-000000000002';
 owner_id uuid:='00000000-0000-4000-8000-000000000003'; foreign_actor uuid:='00000000-0000-4000-8000-000000000099';
 trial uuid:='00000000-0000-4000-8000-000000000004'; id1 uuid:='00000000-0000-4000-8000-000000000010';
 id2 uuid:='00000000-0000-4000-8000-000000000011'; token uuid:='00000000-0000-4000-8000-000000000012';
 binding text:=repeat('b',64); packet text:=repeat('c',64); digest text:=repeat('d',64); pd text:=repeat('e',64);
 v jsonb; t timestamptz:=clock_timestamp();
BEGIN
 IF (SELECT enabled FROM sss_super_ai1_pilot.policy WHERE singleton) THEN RAISE EXCEPTION 'initial policy not disabled'; END IF;
 IF sss_super_ai1_pilot.reserve(id1,org,actor,digest,packet,binding) IS NOT NULL THEN RAISE EXCEPTION 'disabled reservation'; END IF;
 IF NOT sss_super_ai1_pilot.authorize_trial('lwrrrphakpbjhbzljqhn',trial,owner_id,org,actor,binding,packet,repeat('a',64),repeat('f',64),t+interval '1 day',t+interval '1 hour',5000000) THEN RAISE EXCEPTION 'synthetic trial'; END IF;
 IF sss_super_ai1_pilot.reserve(id1,org,foreign_actor,digest,packet,binding) IS NOT NULL OR
    sss_super_ai1_pilot.reserve(id1,org,actor,digest,repeat('f',64),binding) IS NOT NULL OR
    sss_super_ai1_pilot.reserve(id1,org,actor,digest,packet,repeat('a',64)) IS NOT NULL THEN RAISE EXCEPTION 'admission scope'; END IF;
 v:=sss_super_ai1_pilot.reserve(id1,org,actor,digest,packet,binding);
 IF v IS NULL OR v->>'id'<>id1::text OR (v->>'reservedMicrousd')::int<>25000 THEN RAISE EXCEPTION 'permit'; END IF;
 IF sss_super_ai1_pilot.reserve(id2,org,actor,repeat('1',64),packet,binding) IS NOT NULL THEN RAISE EXCEPTION 'second unresolved attempt'; END IF;
 IF NOT sss_super_ai1_pilot.claim(id1,digest,binding,token) THEN RAISE EXCEPTION 'claim'; END IF;
 IF sss_super_ai1_pilot.claim(id1,digest,binding,token) THEN RAISE EXCEPTION 'single claim'; END IF;
 IF sss_super_ai1_pilot.record_receipt(id1,digest,NULL,'not_sent',NULL,NULL,NULL,false,NULL) THEN RAISE EXCEPTION 'claimed request released as not sent'; END IF;
 IF NOT sss_super_ai1_pilot.record_receipt(id1,digest,token,'response_received','fixture-generation-1',1200,220,true,pd) THEN RAISE EXCEPTION 'receipt'; END IF;
 IF sss_super_ai1_pilot.consume_review(id1,org,foreign_actor,pd,binding) OR
    sss_super_ai1_pilot.consume_review(id1,org,actor,repeat('9',64),binding) THEN RAISE EXCEPTION 'foreign or altered review'; END IF;
 IF NOT sss_super_ai1_pilot.consume_review(id1,org,actor,pd,binding) THEN RAISE EXCEPTION 'consume'; END IF;
 IF sss_super_ai1_pilot.consume_review(id1,org,actor,pd,binding) THEN RAISE EXCEPTION 'one use'; END IF;
 IF sss_super_ai1_pilot.reserve(id2,org,actor,repeat('1',64),packet,binding) IS NOT NULL THEN RAISE EXCEPTION 'unreconciled cost released'; END IF;
 IF sss_super_ai1_pilot.reconcile(id1,binding,'wrong-generation',0.001,repeat('7',64)) THEN RAISE EXCEPTION 'wrong generation'; END IF;
 IF NOT sss_super_ai1_pilot.reconcile(id1,binding,'fixture-generation-1',0.0012341,repeat('7',64)) THEN RAISE EXCEPTION 'reconcile'; END IF;
 IF (SELECT actual_microusd FROM sss_super_ai1_pilot.attempts WHERE id=id1)<>1235 THEN RAISE EXCEPTION 'rounding'; END IF;
 IF sss_super_ai1_pilot.reserve(id2,org,actor,repeat('1',64),packet,binding) IS NOT NULL THEN RAISE EXCEPTION 'duplicate approved packet'; END IF;
 IF NOT sss_super_ai1_pilot.pause_trial() THEN RAISE EXCEPTION 'pause'; END IF;
 IF NOT sss_super_ai1_pilot.authorize_trial('lwrrrphakpbjhbzljqhn',gen_random_uuid(),owner_id,org,actor,binding,repeat('2',64),repeat('a',64),repeat('f',64),t+interval '1 day',t+interval '1 hour',5000000) THEN RAISE EXCEPTION 'second trial'; END IF;
 v:=sss_super_ai1_pilot.reserve(id2,org,actor,repeat('3',64),repeat('2',64),binding);
 IF v IS NULL OR NOT sss_super_ai1_pilot.claim(id2,repeat('3',64),binding,token) THEN RAISE EXCEPTION 'second claim'; END IF;
 UPDATE sss_super_ai1_pilot.attempts SET expires_at=clock_timestamp()-interval '1 second' WHERE id=id2;
 IF sss_super_ai1_pilot.recover_expired()<>'uncertain' THEN RAISE EXCEPTION 'claimed recovery'; END IF;
 IF (SELECT actual_microusd FROM sss_super_ai1_pilot.attempts WHERE id=id2) IS NOT NULL THEN RAISE EXCEPTION 'uncertain cost erased'; END IF;
 IF NOT sss_super_ai1_pilot.reconcile(id2,binding,'fixture-generation-2',0.025001,repeat('7',64)) THEN RAISE EXCEPTION 'overrun reconciliation'; END IF;
 IF (SELECT enabled OR NOT overrun FROM sss_super_ai1_pilot.policy WHERE singleton) THEN RAISE EXCEPTION 'overrun not latched'; END IF;
 IF sss_super_ai1_pilot.reserve(gen_random_uuid(),org,actor,repeat('4',64),repeat('2',64),binding) IS NOT NULL THEN RAISE EXCEPTION 'overrun still active'; END IF;
END $$;
DO $$
DECLARE r text;
BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_schema_privilege(r,'sss_super_ai1_pilot','USAGE') OR
     has_table_privilege(r,'sss_super_ai1_pilot.attempts','SELECT') OR
     has_function_privilege(r,'sss_super_ai1_pilot.reserve(uuid,uuid,uuid,text,text,text)','EXECUTE') THEN RAISE EXCEPTION 'unexpected access: %',r; END IF;
 END LOOP;
END $$;
CREATE ROLE sss_super_ai1_runtime_fixture NOLOGIN;
GRANT USAGE ON SCHEMA sss_super_ai1_pilot TO sss_super_ai1_runtime_fixture;
GRANT EXECUTE ON FUNCTION sss_super_ai1_pilot.reserve(uuid,uuid,uuid,text,text,text),
 sss_super_ai1_pilot.claim(uuid,text,text,uuid),sss_super_ai1_pilot.record_receipt(uuid,text,uuid,text,text,integer,integer,boolean,text),
 sss_super_ai1_pilot.consume_review(uuid,uuid,uuid,text,text) TO sss_super_ai1_runtime_fixture;
DO $$
BEGIN
 IF has_table_privilege('sss_super_ai1_runtime_fixture','sss_super_ai1_pilot.attempts','SELECT') OR
 has_function_privilege('sss_super_ai1_runtime_fixture','sss_super_ai1_pilot.pause_trial()','EXECUTE') OR
 has_function_privilege('sss_super_ai1_runtime_fixture','sss_super_ai1_pilot.reconcile(uuid,text,text,numeric,text)','EXECUTE') THEN RAISE EXCEPTION 'runtime privileges expanded'; END IF;
END $$;
SET LOCAL ROLE sss_super_ai1_runtime_fixture;
DO $$
BEGIN
 IF sss_super_ai1_pilot.reserve(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),repeat('0',64),repeat('1',64),repeat('2',64)) IS NOT NULL THEN RAISE EXCEPTION 'runtime bypass'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'SUPER_AI1_D4C2_ISOLATED_LEDGER_PASS';
