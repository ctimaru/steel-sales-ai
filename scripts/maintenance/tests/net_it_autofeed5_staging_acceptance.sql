-- DISPOSABLE DATABASE ONLY. Synthetic local owner and source exist solely in
-- a rolled-back test transaction; never run this file against hosted staging.
BEGIN;
SET LOCAL ROLE service_role;
DO $test$
BEGIN
 BEGIN
  PERFORM public.net_it_autofeed_stage('11111111-1111-4111-8111-111111111111'::uuid,'[]'::jsonb);
  RAISE EXCEPTION 'disabled policy accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;

INSERT INTO auth.users(id) VALUES ('22222222-2222-4222-8222-222222222222');
UPDATE private.net_it_seed1_policy SET enabled=true,
 authorized_by='22222222-2222-4222-8222-222222222222',authorized_at=now(),
 expires_at=now()+interval '1 hour' WHERE singleton;
INSERT INTO private.net_it_seed1_index_sources(id,source_url,source_kind,enabled,added_by,max_links)
VALUES('11111111-1111-4111-8111-111111111111',
 'https://docs.overturemaps.org/guides/places/#sss-autofeed-v1','other',true,
 '22222222-2222-4222-8222-222222222222',250);

SET LOCAL ROLE service_role;
\if :phase1
DO $test$
DECLARE
 source constant uuid := '11111111-1111-4111-8111-111111111111';
 audit constant text := 'https://github.com/ctimaru/steel-sales-ai/blob/1d814e0adc9723b5bcf49e6f992da7824068ca31/services/worker/audits/net_it_mass13_phase1_20261205_gers.csv';
 base jsonb;
 items jsonb := '[]'::jsonb;
 category text;
 n integer := 0;
 result jsonb;
BEGIN
 base := jsonb_build_object('domain','fixture.it','url','https://fixture.it/','evidence',audit,
  'gers_id','33333333-3333-4333-8333-333333333333','release','2026-11-18.0',
  'source_license','CDLA-Permissive-2.0','region_bucket','lombardia','taxonomy','metal_plating_service');
 FOREACH category IN ARRAY ARRAY['b2b_industrial_and_machine_service','metal_material_expert','metal_plating_service','welding_supply_store','industrial_spares_and_products_wholesaler','iron_and_steel_store','hardware_and_fastener_manufacturer','vehicle_parts_manufacturer'] LOOP
  n:=n+1;
  items:=items||jsonb_build_array(base||jsonb_build_object('domain','fixture'||n||'.it','url','https://fixture'||n||'.it/','taxonomy',category));
 END LOOP;
 result:=public.net_it_autofeed_stage(source,items);
 IF (result->>'staged')::int<>8 OR (result->>'published')::int<>0 THEN RAISE EXCEPTION 'eight categories failed'; END IF;
 result:=public.net_it_autofeed_stage(source,items);
 IF (result->>'staged')::int<>0 OR (result->>'already_known')::int<>8 THEN RAISE EXCEPTION 'dedup failed'; END IF;
 BEGIN
  PERFORM public.net_it_autofeed_stage(source,jsonb_build_array(base||jsonb_build_object('release','2026-10-21.0')));
  RAISE EXCEPTION 'wrong release accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.net_it_autofeed_stage(source,jsonb_build_array(base||jsonb_build_object('evidence','https://github.com/ctimaru/steel-sales-ai/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/services/worker/audits/other.csv')));
  RAISE EXCEPTION 'wrong audit accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.net_it_autofeed_stage(source,jsonb_build_array(base||jsonb_build_object('source_license','unknown')));
  RAISE EXCEPTION 'unlicensed provenance accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $test$;
RESET ROLE;
DO $check$
BEGIN
 IF (SELECT count(*) FROM private.net_it_seed1_domains)<>8
    OR (SELECT count(*) FROM private.net_it_overture_provenance)<>8
    OR EXISTS(SELECT 1 FROM public.network_companies)
    OR md5(pg_get_functiondef('private.net_it_seed1_stage_impl(uuid,jsonb)'::regprocedure))<>'ae629ffdaa6f2dd763b7fcef4b7b4bf7'
    OR md5((SELECT proacl::text FROM pg_proc WHERE oid='private.net_it_seed1_stage_impl(uuid,jsonb)'::regprocedure))<>'db23e67d6fad77fdfa003856d807d6af'
 THEN RAISE EXCEPTION 'post-migration contract failed'; END IF;
 RAISE NOTICE 'AUTOFEED5_REAL_BASELINE_PHASE1_PASS';
END $check$;
\else
DO $test$
DECLARE
 source constant uuid := '11111111-1111-4111-8111-111111111111';
 base jsonb := jsonb_build_object('domain','fixture.it','url','https://fixture.it/',
 'evidence','https://github.com/ctimaru/steel-sales-ai/blob/1d814e0adc9723b5bcf49e6f992da7824068ca31/services/worker/audits/net_it_mass13_phase1_20261205_gers.csv',
 'gers_id','33333333-3333-4333-8333-333333333333','release','2026-11-18.0',
 'source_license','CDLA-Permissive-2.0','region_bucket','lombardia','taxonomy','metal_plating_service');
 result jsonb;
BEGIN
 BEGIN
  PERFORM public.net_it_autofeed_stage(source,jsonb_build_array(base));
  RAISE EXCEPTION 'new category admitted before migration';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 result:=public.net_it_autofeed_stage(source,jsonb_build_array(base||jsonb_build_object('taxonomy','metal_supplier')));
 IF (result->>'staged')::int<>1 OR (result->>'published')::int<>0 THEN RAISE EXCEPTION 'legacy taxonomy failed'; END IF;
END $test$;
RESET ROLE;
DO $check$
BEGIN
 IF (SELECT count(*) FROM private.net_it_seed1_domains)<>1
 OR (SELECT count(*) FROM private.net_it_overture_provenance)<>1
 OR EXISTS(SELECT 1 FROM public.network_companies)
 THEN RAISE EXCEPTION 'legacy contract failed'; END IF;
 RAISE NOTICE 'AUTOFEED5_REAL_BASELINE_LEGACY_PASS';
END $check$;
\endif
ROLLBACK;
DO $check$
BEGIN
 IF private.net_it_seed1_policy_active()
 OR EXISTS(SELECT 1 FROM private.net_it_seed1_index_sources)
 OR EXISTS(SELECT 1 FROM private.net_it_seed1_domains)
 OR EXISTS(SELECT 1 FROM private.net_it_overture_provenance)
 OR EXISTS(SELECT 1 FROM auth.users)
 THEN RAISE EXCEPTION 'synthetic data escaped rollback'; END IF;
 RAISE NOTICE 'AUTOFEED5_SYNTHETIC_ROLLBACK_PASS';
END $check$;
