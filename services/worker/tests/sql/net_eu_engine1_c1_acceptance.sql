-- Synthetic, disposable PG17 acceptance; real DE reconciler and C1 SQL.
CREATE FUNCTION pg_temp.eu_pointer(d text,n integer,c text,p integer DEFAULT 0,r text DEFAULT '2026-11-18.0')
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('domain',d,'website','https://'||d||'/',
  'gers_id','00000000-0000-4000-8000-'||lpad(n::text,12,'0'),
  'country_hint',c,'category_hint','metal_fabricator','source_primary_taxonomy','metal_fabricator',
  'source_dataset','meta','source_license','CDLA-Permissive-2.0',
  'source_release',r,'source_window',p,'search_tile','1-2','discovery_confidence',0.95,
  'status','research_only')
$$;
CREATE FUNCTION pg_temp.eu_report(items jsonb,c text,p integer DEFAULT 0,r text DEFAULT '2026-11-18.0')
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('contract','net-eu-overture-audit-v1','country',c,'release',r,'page',p,
  'checkpoint_key',jsonb_build_array('net-eu-discovery-plan-v1',c,r,p),
  'observed_places',jsonb_array_length(items),'valid_pointers',jsonb_array_length(items),
  'held_conflicting_pairs',0,'eligible_unique_pointers',jsonb_array_length(items),
  'returned_candidates',jsonb_array_length(items),'staged',0,'published',0,
  'first_party_required',true,'cross_catalog_dedup_required',true,'candidates',items)
$$;
INSERT INTO public.network_companies VALUES ('www.known.ro.','RO');
INSERT INTO public.network_netfast3_suppressed_domains VALUES ('blocked.ro');
INSERT INTO private.net_it_seed1_domains VALUES ('legacy.it');
INSERT INTO private.net_it_overture_provenance(domain,overture_gers_id)
 VALUES('different.it','00000000-0000-4000-8000-000000000005');

DO $test$
DECLARE batch jsonb; report jsonb; result jsonb; bad jsonb; item jsonb; role_name text;
BEGIN
  FOR role_name IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
    IF has_table_privilege(role_name,'private.net_eu_engine1_policy','UPDATE')
       OR has_table_privilege(role_name,'private.net_eu_engine1_windows','SELECT')
       OR has_table_privilege(role_name,'private.net_eu_engine1_queue','INSERT')
       OR has_table_privilege(role_name,'private.net_eu_engine1_queue','SELECT')
       OR has_function_privilege(role_name,'private.net_eu_engine1_stage_window(jsonb,boolean)','EXECUTE') THEN
       RAISE EXCEPTION 'ACL regression';
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM pg_class WHERE oid IN ('private.net_eu_engine1_policy'::regclass,
        'private.net_eu_engine1_windows'::regclass,'private.net_eu_engine1_queue'::regclass)
        AND relrowsecurity)<>3 THEN RAISE EXCEPTION 'RLS missing'; END IF;
  batch:=jsonb_build_array(pg_temp.eu_pointer('fresh.ro',1,'RO'),
    pg_temp.eu_pointer('known.ro',2,'RO'),pg_temp.eu_pointer('sub.blocked.ro',3,'RO'),
    pg_temp.eu_pointer('legacy.it',4,'RO'),pg_temp.eu_pointer('fresh-gers.ro',5,'RO'));
  report:=pg_temp.eu_report(batch,'RO');
  BEGIN
    PERFORM private.net_eu_engine1_stage_window(report,true);
    RAISE EXCEPTION 'disabled accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='disabled accepted' OR SQLERRM NOT LIKE '%disabled or expired%' THEN RAISE; END IF;
  END;
  UPDATE private.net_eu_engine1_policy SET intake_enabled=true,
    expires_at=clock_timestamp()+interval '1 hour',daily_candidate_cap=20;
  BEGIN
    PERFORM private.net_eu_engine1_stage_window(report);
    RAISE EXCEPTION 'implicit commit accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='implicit commit accepted' THEN RAISE; END IF;
  END;
  result:=private.net_eu_engine1_stage_window(report,true);
  IF (result->>'new_queue_rows')::int<>5 OR (result->>'held')::int<>4
     OR (result->>'published')::int<>0 THEN RAISE EXCEPTION 'unexpected intake %',result; END IF;
  IF (SELECT count(*) FROM private.net_eu_engine1_queue WHERE state='awaiting_adapter')<>1
     OR NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_queue WHERE domain='sub.blocked.ro' AND disposition='suppressed')
     OR NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_queue WHERE domain='fresh-gers.ro' AND disposition='national_gers_hold')
     THEN RAISE EXCEPTION 'missing cross-catalog hold'; END IF;
  result:=private.net_eu_engine1_stage_window(report,true);
  IF result->>'replayed'<>'true' OR (result->>'new_queue_rows')::int<>0 THEN RAISE EXCEPTION 'replay changed queue'; END IF;
  BEGIN
    PERFORM private.net_eu_engine1_stage_window(report||'{"observed_places":6}'::jsonb,true);
    RAISE EXCEPTION 'changed replay accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='changed replay accepted' OR SQLERRM NOT LIKE '%conflicting checkpoint%' THEN RAISE; END IF;
  END;
  item:=pg_temp.eu_pointer('another.de',1,'DE');
  result:=private.net_eu_engine1_stage_window(pg_temp.eu_report(jsonb_build_array(item),'DE'),true);
  IF (result->>'held')::int<>1 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_queue WHERE state='awaiting_adapter')
    THEN RAISE EXCEPTION 'cross-country GERS not held on both sides'; END IF;
  item:=pg_temp.eu_pointer('new-root.ro',6,'RO',1);
  result:=private.net_eu_engine1_stage_window(pg_temp.eu_report(jsonb_build_array(item),'RO',1),true);
  result:=private.net_eu_engine1_stage_window(pg_temp.eu_report(jsonb_build_array(
    pg_temp.eu_pointer('sub.new-root.ro',7,'DE',1)),'DE',1),true);
  IF EXISTS(SELECT 1 FROM private.net_eu_engine1_queue WHERE state='awaiting_adapter')
    THEN RAISE EXCEPTION 'related domains not held'; END IF;
  item:=pg_temp.eu_pointer('bad.ro',8,'RO',2);
  report:=pg_temp.eu_report(jsonb_build_array(item),'RO',2);
  FOR bad IN SELECT x FROM (VALUES
    (report||'{"eligible_unique_pointers":2}'::jsonb),
    (report||'{"published":1}'::jsonb),
    (report||'{"page":"2"}'::jsonb),
    (report||'{"observed_places":1281}'::jsonb),
    (pg_temp.eu_report(jsonb_build_array(item,item),'RO',2)),
    (pg_temp.eu_report(jsonb_build_array(item||'{"source_license":"ODbL"}'::jsonb),'RO',2)),
    (pg_temp.eu_report(jsonb_build_array(item||'{"source_dataset":"unknown"}'::jsonb),'RO',2)),
    (pg_temp.eu_report(jsonb_build_array(item||'{"country_hint":"DE"}'::jsonb),'RO',2)),
    (pg_temp.eu_report(jsonb_build_array(item||'{"search_tile":"3-2"}'::jsonb),'RO',2)),
    (pg_temp.eu_report(jsonb_build_array(item||'{"legal_name":"not verified"}'::jsonb),'RO',2)),
    (pg_temp.eu_report(jsonb_build_array(item||'{"source_primary_taxonomy":123}'::jsonb),'RO',2))
  ) AS t(x) LOOP
    BEGIN
      PERFORM private.net_eu_engine1_stage_window(bad,true);
      RAISE EXCEPTION 'bad report accepted';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM='bad report accepted' THEN RAISE; END IF;
    END;
  END LOOP;
  IF (SELECT count(*) FROM private.net_eu_engine1_windows)<>4 THEN RAISE EXCEPTION 'bad checkpoint written'; END IF;
  UPDATE private.net_eu_engine1_policy SET daily_candidate_cap=8;
  BEGIN
    PERFORM private.net_eu_engine1_stage_window(report,true);
    RAISE EXCEPTION 'cap exceeded';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='cap exceeded' OR SQLERRM NOT LIKE '%budget exceeded%' THEN RAISE; END IF;
  END;
  UPDATE private.net_eu_engine1_policy SET expires_at=clock_timestamp()-interval '1 sec';
  BEGIN
    PERFORM private.net_eu_engine1_stage_window(report,true);
    RAISE EXCEPTION 'expired accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='expired accepted' OR SQLERRM NOT LIKE '%disabled or expired%' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM private.net_eu_engine1_queue)<>8
     OR (SELECT count(*) FROM public.network_companies)<>3
     OR EXISTS(SELECT 1 FROM private.net_de_overture_leads) THEN
     RAISE EXCEPTION 'unexpected queue or canonical side effect';
  END IF;
  RAISE NOTICE 'EU_C1_PASS: ACL/RLS, default off, explicit commit, replay, cap/expiry, truncation, cross-catalog, cross-country/related-domain hold and no canonical writes';
END;
$test$;
