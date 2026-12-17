-- Run after C1 acceptance in the same disposable PostgreSQL session.
CREATE FUNCTION pg_temp.eu_native(p jsonb,label text DEFAULT 'Synthetic industrial company')
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('gers_id',p->'gers_id','domain',p->'domain',
   'website',p->'website','source_dataset',p->'source_dataset') ||
 CASE p->>'country_hint' WHEN 'DE' THEN jsonb_build_object(
   'category_hint',private.net_eu_engine1_native_category(p->>'category_hint'),
   'source_license',p->'source_license','source_release',p->'source_release','country_hint','DE',
   'discovery_longitude',11.1,'discovery_latitude',50.1,
   'discovery_confidence',p->'discovery_confidence','status','research_only')
 ELSE jsonb_build_object('label',label,'category',private.net_eu_engine1_native_category(p->>'category_hint'),
   'license',p->'source_license','country','RO','longitude',26.1,'latitude',46.1,
   'confidence',p->'discovery_confidence') END
$$;
CREATE FUNCTION pg_temp.eu_prepared(p jsonb,payload jsonb)
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('pointer',p,'national_payload',payload,'source_taxonomy',p->'category_hint',
   'target_contract',CASE p->>'country_hint' WHEN 'DE' THEN 'net-de-auto1-b-review-v1' ELSE 'net-ro-overture1-v1' END)
$$;
CREATE FUNCTION pg_temp.eu_held(p jsonb)
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('domain',p->'domain','gers_id',p->'gers_id',
   'reason','missing_or_conflicting_source_evidence')
$$;
CREATE FUNCTION pg_temp.eu_bundle(r jsonb,prepared jsonb,held jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('contract','net-eu-national-adapter-evidence-v1',
   'checkpoint_key',r->'checkpoint_key','country',r->'country','release',r->'release',
   'c1_report',r,'prepared',prepared,'held_for_adapter',held,'national_writes',0,
   'published',0,'requires_atomic_handoff',true)
$$;

DO $test$
DECLARE p jsonb; h jsonb; de jsonb; r jsonb; bundle jsonb; bad jsonb; native jsonb;
 result jsonb; t_ro uuid; t_de uuid; n integer; role_name text;
 rel text:='2026-12-01.0'; held_source jsonb; before_windows integer;
BEGIN
 FOR role_name IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
   IF has_table_privilege(role_name,'private.net_eu_engine1_adapter_windows','SELECT')
     OR has_table_privilege(role_name,'private.net_eu_engine1_adapter_evidence','INSERT')
     OR has_function_privilege(role_name,'private.net_eu_engine1_stage_adapter_window(jsonb,boolean)','EXECUTE')
     OR has_function_privilege(role_name,'private.net_eu_engine1_prepare_handoff(uuid)','EXECUTE') THEN
       RAISE EXCEPTION 'D2 ACL regression';
   END IF;
 END LOOP;
 IF (SELECT count(*) FROM pg_class WHERE oid IN ('private.net_eu_engine1_adapter_windows'::regclass,
   'private.net_eu_engine1_adapter_evidence'::regclass) AND relrowsecurity)<>2 THEN
   RAISE EXCEPTION 'D2 RLS missing'; END IF;
 p:=pg_temp.eu_pointer('d2-ready.ro',501,'RO',0,rel)||'{"category_hint":"laser_cutting_service"}'::jsonb;
 h:=pg_temp.eu_pointer('d2-held.ro',502,'RO',0,rel);
 r:=pg_temp.eu_report(jsonb_build_array(p,h),'RO',0,rel);
 native:=pg_temp.eu_native(p);
 bundle:=pg_temp.eu_bundle(r,jsonb_build_array(pg_temp.eu_prepared(p,native)),jsonb_build_array(pg_temp.eu_held(h)));
 BEGIN
   PERFORM private.net_eu_engine1_stage_adapter_window(bundle,true);
   RAISE EXCEPTION 'disabled intake accepted';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM='disabled intake accepted' OR SQLERRM NOT LIKE '%disabled or expired%' THEN RAISE; END IF;
 END;
 UPDATE private.net_eu_engine1_policy SET intake_enabled=true,expires_at=clock_timestamp()+interval '1 hour',daily_candidate_cap=100;
 SELECT count(*) INTO before_windows FROM private.net_eu_engine1_windows;
 FOR bad IN SELECT x FROM (VALUES
   (bundle-'held_for_adapter'),
   (bundle||'{"national_writes":1}'::jsonb),
   (bundle||'{"country":"DE"}'::jsonb),
   (pg_temp.eu_bundle(r,'[]'::jsonb,jsonb_build_array(pg_temp.eu_held(h)))),
   (pg_temp.eu_bundle(r,jsonb_build_array(pg_temp.eu_prepared(p,native),pg_temp.eu_prepared(p,native)))),
   (pg_temp.eu_bundle(r,jsonb_build_array(pg_temp.eu_prepared(p,native||'{"longitude":99}'::jsonb)),jsonb_build_array(pg_temp.eu_held(h)))),
   (pg_temp.eu_bundle(r,jsonb_build_array(pg_temp.eu_prepared(p,native||'{"longitude":22.6}'::jsonb)),jsonb_build_array(pg_temp.eu_held(h)))),
   (pg_temp.eu_bundle(r,jsonb_build_array(pg_temp.eu_prepared(p,native||'{"category":"steel_mill"}'::jsonb)),jsonb_build_array(pg_temp.eu_held(h)))),
   (pg_temp.eu_bundle(r,jsonb_build_array(pg_temp.eu_prepared(p,native||'{"label":"<html>"}'::jsonb)),jsonb_build_array(pg_temp.eu_held(h)))),
   (pg_temp.eu_bundle(r,jsonb_build_array(pg_temp.eu_prepared(p,native||'{"legal_name":"unverified"}'::jsonb)),jsonb_build_array(pg_temp.eu_held(h)))),
   (pg_temp.eu_bundle(r,jsonb_build_array(pg_temp.eu_prepared(p||'{"source_dataset":"krick"}'::jsonb,native)),jsonb_build_array(pg_temp.eu_held(h))))
 ) t(x) LOOP
   BEGIN
     PERFORM private.net_eu_engine1_stage_adapter_window(bad,true);
     RAISE EXCEPTION 'bad adapter accepted';
   EXCEPTION WHEN raise_exception THEN IF SQLERRM='bad adapter accepted' THEN RAISE; END IF;
   END;
 END LOOP;
 IF (SELECT count(*) FROM private.net_eu_engine1_windows)<>before_windows
   OR EXISTS(SELECT 1 FROM private.net_eu_engine1_adapter_evidence) THEN RAISE EXCEPTION 'invalid bundle wrote state'; END IF;
 result:=private.net_eu_engine1_stage_adapter_window(bundle,true);
 IF (result->>'new_evidence')::int<>2 OR (result->>'national_writes')::int<>0 THEN RAISE EXCEPTION 'paired intake failed %',result; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_adapter_evidence WHERE domain='d2-ready.ro' AND state='prepared' AND payload=native)
    OR NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_queue WHERE domain='d2-held.ro' AND state='held')
    THEN RAISE EXCEPTION 'prepared/held state incorrect'; END IF;
 result:=private.net_eu_engine1_stage_adapter_window(bundle,true);
 IF result->>'replayed'<>'true' THEN RAISE EXCEPTION 'exact replay failed'; END IF;
 BEGIN
   PERFORM private.net_eu_engine1_stage_adapter_window(pg_temp.eu_bundle(r,
     jsonb_build_array(pg_temp.eu_prepared(p,native||'{"longitude":26.2}'::jsonb)),jsonb_build_array(pg_temp.eu_held(h))),true);
   RAISE EXCEPTION 'changed replay accepted';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM='changed replay accepted' OR SQLERRM NOT LIKE '%conflicting adapter replay%' THEN RAISE; END IF;
 END;
 de:=pg_temp.eu_pointer('d2-ready.de',601,'DE',0,rel);
 r:=pg_temp.eu_report(jsonb_build_array(de),'DE',0,rel);
 PERFORM private.net_eu_engine1_stage_adapter_window(pg_temp.eu_bundle(r,
   jsonb_build_array(pg_temp.eu_prepared(de,pg_temp.eu_native(de)))),true);
 -- Direct legacy C1 ingestion without the D1 evidence must not be routed.
 PERFORM private.net_eu_engine1_stage_window(pg_temp.eu_report(jsonb_build_array(
   pg_temp.eu_pointer('d2-direct.ro',503,'RO',1,rel)),'RO',1,rel),true);
 UPDATE private.net_eu_engine1_route_policy SET enabled=true,daily_cap=20,expires_at=clock_timestamp()+interval '1 hour';
 UPDATE private.net_eu_engine1_route_markets SET enabled=true,daily_cap=10,max_inflight=2;
 result:=private.net_eu_engine1_route_claim('RO',10);
 IF jsonb_array_length(result->'leases')<>1 OR result#>>'{leases,0,domain}'<>'d2-ready.ro' THEN RAISE EXCEPTION 'RO fenced claim %',result; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_queue WHERE domain='d2-direct.ro' AND state='held'
   AND disposition='adapter_evidence_missing') THEN RAISE EXCEPTION 'missing evidence routed'; END IF;
 t_ro:=(result#>>'{leases,0,token}')::uuid;
 result:=private.net_eu_engine1_prepare_handoff(t_ro);
 IF result->>'status'<>'prepared_only' OR result->'native_payload'<>native OR result->>'national_writes'<>'0'
   THEN RAISE EXCEPTION 'RO handoff preparation failed %',result; END IF;
 result:=private.net_eu_engine1_route_claim('DE',10);
 IF jsonb_array_length(result->'leases')<>1 OR result#>>'{leases,0,domain}'<>'d2-ready.de' THEN RAISE EXCEPTION 'DE fenced claim %',result; END IF;
 t_de:=(result#>>'{leases,0,token}')::uuid;
 result:=private.net_eu_engine1_prepare_handoff(t_de);
 IF result->>'status'<>'prepared_only' OR result#>>'{native_payload,discovery_longitude}'<>'11.1' THEN RAISE EXCEPTION 'DE native data absent'; END IF;
 -- Later contradictory coordinates hold the original evidence and active lease.
 p:=p||'{"source_window":2}'::jsonb;
 r:=pg_temp.eu_report(jsonb_build_array(p),'RO',2,rel);
 PERFORM private.net_eu_engine1_stage_adapter_window(pg_temp.eu_bundle(r,
   jsonb_build_array(pg_temp.eu_prepared(p,pg_temp.eu_native(p)||'{"longitude":26.2}'::jsonb))),true);
 IF private.net_eu_engine1_prepare_handoff(t_ro)->>'status'<>'held' OR NOT EXISTS(
   SELECT 1 FROM private.net_eu_engine1_adapter_evidence WHERE domain='d2-ready.ro' AND state='held' AND payload=native)
   THEN RAISE EXCEPTION 'later contradictory observation not fenced'; END IF;
 -- Reconcile opt-outs at the point of preparation, not at discovery only.
 INSERT INTO public.network_netfast3_suppressed_domains VALUES('d2-ready.de');
 IF private.net_eu_engine1_prepare_handoff(t_de)->>'status'<>'held' THEN RAISE EXCEPTION 'fresh suppression ignored'; END IF;
 IF EXISTS(SELECT 1 FROM private.net_de_overture_leads) OR (SELECT count(*) FROM public.network_companies)<>3
   OR EXISTS(SELECT 1 FROM private.net_eu_engine1_route_jobs WHERE state='leased') THEN RAISE EXCEPTION 'unexpected national/lease write'; END IF;
 RAISE NOTICE 'EU_D2A_PASS: paired atomic intake, immutable payloads, native contracts, complete coverage, invalid payload rollback, conflicts, stale rights, missing evidence and ACL/RLS; zero national writes';
END;
$test$;
