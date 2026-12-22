-- Called after loading historical stage definition and guarded review SQL.
DO $test$
DECLARE
 v_source constant uuid := '11111111-1111-4111-8111-111111111111';
 audit constant text := 'https://github.com/ctimaru/steel-sales-ai/blob/cd4bb60b33ebf289ffe81c16333051c6e791c8f1/services/worker/audits/net_it_mass13_phase2_20261211_gers.csv';
 old_audit constant text := 'https://github.com/ctimaru/steel-sales-ai/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/services/worker/audits/old.csv';
 base jsonb;
 item jsonb;
 items jsonb := '[]'::jsonb;
 result jsonb;
 category text;
 n integer := 0;
 cap integer;
 old_def text;
 new_def text;
BEGIN
 SELECT b.def,b.cap INTO old_def,cap FROM private.test_baseline b;
 new_def := pg_get_functiondef('private.net_it_seed1_stage_impl(uuid,jsonb)'::regprocedure);
 IF position('v_today+v_received>'||cap IN new_def)=0
    OR position('v_queue>=100' IN new_def)=0 OR position('v_queue+v_received>500' IN new_def)=0
    OR has_function_privilege('anon','public.net_it_autofeed_stage(uuid,jsonb)','execute')
    OR has_function_privilege('authenticated','public.net_it_autofeed_stage(uuid,jsonb)','execute')
    OR NOT has_function_privilege('service_role','public.net_it_autofeed_stage(uuid,jsonb)','execute')
    OR NOT has_function_privilege('service_role','private.net_it_seed1_stage_impl(uuid,jsonb)','execute') THEN
   RAISE EXCEPTION 'caps or ACL changed';
 END IF;
 base := jsonb_build_object('domain','demo.it','url','https://demo.it/','evidence',audit,
  'gers_id','33333333-3333-4333-8333-333333333333','release','2026-11-18.0',
  'source_license','CDLA-Permissive-2.0','region_bucket','lombardia','taxonomy','hydraulic_equipment_supplier');
 FOREACH category IN ARRAY ARRAY['auto_manufacturer','hydraulic_equipment_supplier','aircraft_manufacturer','hydraulic_repair_service','b2b_equipment_maintenance_and_repair','boat_and_ship_manufacturer','vehicle_manufacturer'] LOOP
   n := n+1;
   items := items || jsonb_build_array(base || jsonb_build_object('domain','demo'||n||'.it','url','https://demo'||n||'.it/','taxonomy',category));
 END LOOP;
 -- All seven categories accepted as pointers, and no fabricated publication.
 result:=private.net_it_seed1_stage_impl(v_source,items);
 IF (result->>'staged')::int<>7 OR (result->>'published')::int<>0 OR
    (SELECT count(*) FROM private.net_it_overture_provenance)<>7 THEN RAISE EXCEPTION 'phase2 staging failed'; END IF;
 result:=private.net_it_seed1_stage_impl(v_source,items);
 IF (result->>'already_known')::int<>7 OR (result->>'staged')::int<>0 THEN RAISE EXCEPTION 'dedup failed'; END IF;
 -- Five existing registry exclusions preserved.
 INSERT INTO public.network_companies VALUES ('KNOWN.IT');
 INSERT INTO public.network_company_discovery_candidates VALUES ('known2.it');
 INSERT INTO private.network_web_research_seeds VALUES ('known3.it');
 INSERT INTO public.network_netfast3_suppressed_domains VALUES ('known4.it');
 INSERT INTO private.net_it_seed1_domains(domain,source_id,status) VALUES ('known5.it',v_source,'candidate');
 items:='[]'::jsonb;
 FOR n IN 1..5 LOOP
   item:=to_jsonb(CASE WHEN n=1 THEN 'known.it' ELSE 'known'||n||'.it' END);
   items:=items||jsonb_build_array(base||jsonb_build_object('domain',item#>>'{}','url','https://'||(item#>>'{}')||'/'));
 END LOOP;
 result:=private.net_it_seed1_stage_impl(v_source,items);
 IF (result->>'staged')::int<>0 OR (result->>'already_known')::int<>5 THEN RAISE EXCEPTION 'registry exclusion failed'; END IF;
 -- New categories cannot be passed from a different immutable audit.
 BEGIN
  PERFORM private.net_it_seed1_stage_impl(v_source,jsonb_build_array(base||jsonb_build_object('evidence',old_audit)));
  RAISE EXCEPTION 'wrong audit accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM private.net_it_seed1_stage_impl(v_source,jsonb_build_array(base||jsonb_build_object('release','2026-10-21.0')));
  RAISE EXCEPTION 'wrong release accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM private.net_it_seed1_stage_impl(v_source,jsonb_build_array(base||jsonb_build_object('taxonomy','manufacturer')));
  RAISE EXCEPTION 'broad taxonomy accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM private.net_it_seed1_stage_impl(v_source,jsonb_build_array(base||jsonb_build_object('source_license','unknown')));
  RAISE EXCEPTION 'wrong license accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM private.net_it_seed1_stage_impl(v_source,jsonb_build_array(base||jsonb_build_object('taxonomy','automation_service')));
  RAISE EXCEPTION 'held taxonomy accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM private.net_it_seed1_stage_impl(v_source,jsonb_build_array(base||jsonb_build_object('evidence','https://github.com/ctimaru/steel-sales-ai/blob/1d814e0adc9723b5bcf49e6f992da7824068ca31/services/worker/audits/net_it_mass13_phase1_20261205_gers.csv')));
  RAISE EXCEPTION 'phase1 audit accepted for phase2 taxonomy';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 -- Original taxonomy still works on a separately immutable approved audit.
 result:=private.net_it_seed1_stage_impl(v_source,jsonb_build_array(base||jsonb_build_object('taxonomy','metal_fabricator','evidence',old_audit)));
 IF (result->>'staged')::int<>1 THEN RAISE EXCEPTION 'old category regression'; END IF;
 -- Inactive policy still denies.
 UPDATE private.test_policy SET active=false;
 BEGIN
  PERFORM private.net_it_seed1_stage_impl(v_source,jsonb_build_array(base));
  RAISE EXCEPTION 'inactive policy accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE private.test_policy SET active=true;
 -- Fill the daily count to its exact existing ceiling without filling queue.
 UPDATE private.net_it_seed1_domains SET status='candidate';
 INSERT INTO private.net_it_seed1_domains(domain,source_id,status)
 SELECT 'cap'||g||'.it',v_source,'candidate' FROM generate_series(1,cap-(SELECT count(*)::int FROM private.net_it_seed1_domains)) g;
 result:=private.net_it_seed1_stage_impl(v_source,jsonb_build_array(base||jsonb_build_object('domain','held.it','url','https://held.it/')));
 IF result->>'status'<>'capacity_hold' OR (result->>'staged')::int<>0 THEN RAISE EXCEPTION 'daily cap regression'; END IF;
 RAISE NOTICE 'AUTOFEED5_PHASE2_SQL_PASS cap=%',cap;
END $test$;
TRUNCATE private.net_it_seed1_domains,private.net_it_overture_provenance,public.network_companies,public.network_company_discovery_candidates,private.network_web_research_seeds,public.network_netfast3_suppressed_domains,private.test_baseline;
UPDATE private.net_it_seed1_index_sources SET last_result=NULL;
