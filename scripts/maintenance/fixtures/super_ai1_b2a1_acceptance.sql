-- Synthetic rows only, inserted inside the rollback transaction.
INSERT INTO public.organizations(id,onboarding_status) VALUES ('00000000-0000-4000-8000-000000000011'::uuid,'active'),('00000000-0000-4000-8000-000000000012'::uuid,'active'),('00000000-0000-4000-8000-000000000013'::uuid,'active');
INSERT INTO public.organization_memberships(organization_id,user_id,status) VALUES ('00000000-0000-4000-8000-000000000011'::uuid,'00000000-0000-4000-8000-000000000021'::uuid,'active'),('00000000-0000-4000-8000-000000000012'::uuid,'00000000-0000-4000-8000-000000000022'::uuid,'active'),('00000000-0000-4000-8000-000000000013'::uuid,'00000000-0000-4000-8000-000000000023'::uuid,'active');
INSERT INTO public.organization_product_entitlement_events(organization_id,product_key,event_type,effective_at,expires_at,event_order) VALUES
 ('00000000-0000-4000-8000-000000000011'::uuid,'network_pro_producers_it','granted',now()-interval '1 day',now()+interval '1 day',1),
 ('00000000-0000-4000-8000-000000000012'::uuid,'network_pro_producers_eu','granted',now()-interval '1 day',now()+interval '1 day',2);
INSERT INTO public.network_companies(id,legal_name,country_code,publication_status,website_domain,website_url) VALUES
 ('00000000-0000-4000-8000-000000000101'::uuid,'Synthetic Italy Tube Mill','IT','published','it.example.test','https://it.example.test/'),
 ('00000000-0000-4000-8000-000000000102'::uuid,'Synthetic Romania Tube Mill','RO','published','ro.example.test','https://ro.example.test/');
INSERT INTO public.network_company_roles(id,canonical_key,status) VALUES ('00000000-0000-4000-8000-000000000201'::uuid,'producer','active');
INSERT INTO public.network_company_role_assignments(company_id,role_id) VALUES ('00000000-0000-4000-8000-000000000101'::uuid,'00000000-0000-4000-8000-000000000201'::uuid),('00000000-0000-4000-8000-000000000102'::uuid,'00000000-0000-4000-8000-000000000201'::uuid);
INSERT INTO public.network_product_families(id,canonical_key,status) VALUES ('00000000-0000-4000-8000-000000000301'::uuid,'tubes_pipes','active');
INSERT INTO public.network_company_products(company_id,product_family_id,relationship_type) VALUES ('00000000-0000-4000-8000-000000000101'::uuid,'00000000-0000-4000-8000-000000000301'::uuid,'produces'),('00000000-0000-4000-8000-000000000102'::uuid,'00000000-0000-4000-8000-000000000301'::uuid,'produces');
INSERT INTO private.network_producer_catalog_links(company_id,title,source_url,document_type) VALUES
 ('00000000-0000-4000-8000-000000000101'::uuid,'Synthetic technical catalogue','https://it.example.test/catalog.pdf','official_pdf');
INSERT INTO private.network_producer_technical_claims(id,company_id,product_scope,claim_kind,claim_value,source_url,source_title) VALUES
 ('00000000-0000-4000-8000-000000000501'::uuid,'00000000-0000-4000-8000-000000000101'::uuid,'tubes_pipes','technical_standard','EN 10219','https://it.example.test/catalog.pdf','Synthetic catalogue'),
 ('00000000-0000-4000-8000-000000000502'::uuid,'00000000-0000-4000-8000-000000000101'::uuid,'tubes_pipes','steel_grade','S355J2H','https://it.example.test/catalog.pdf','Synthetic catalogue'),
 ('00000000-0000-4000-8000-000000000503'::uuid,'00000000-0000-4000-8000-000000000101'::uuid,'tubes_pipes','dimension_range','200x100x6','https://it.example.test/catalog.pdf','Synthetic catalogue'),
 ('00000000-0000-4000-8000-000000000504'::uuid,'00000000-0000-4000-8000-000000000102'::uuid,'tubes_pipes','steel_grade','S355J2H','https://ro.example.test/products','Synthetic Romanian site');
INSERT INTO public.network_company_discovery_candidates(id) VALUES ('00000000-0000-4000-8000-000000000401'::uuid);
INSERT INTO public.network_company_discovery_runs(id) VALUES ('00000000-0000-4000-8000-000000000402'::uuid);
INSERT INTO private.net_eu_tubifici1_identity_evidence(id,candidate_id,run_id,country_code,reviewer_version,verdict)
 VALUES ('00000000-0000-4000-8000-000000000403'::uuid,'00000000-0000-4000-8000-000000000401'::uuid,'00000000-0000-4000-8000-000000000402'::uuid,'RO','fixture-v1','observed_match');
INSERT INTO private.net_eu_tubifici1_manufacturing_proofs(candidate_id,identity_evidence_id,factory_country_code,process_code,source_url,source_kind,proof_note,proof_status,published_company_id,published_at)
 VALUES ('00000000-0000-4000-8000-000000000401'::uuid,'00000000-0000-4000-8000-000000000403'::uuid,'RO','cold_formed_tubes_profiles','https://ro.example.test/products','first_party_html','Synthetic factory proof only','qualified_firstparty','00000000-0000-4000-8000-000000000102'::uuid,now());
INSERT INTO private.net_eu_tubifici1_publication_ledger(candidate_id,company_id,identity_evidence_id,source_url)
 VALUES ('00000000-0000-4000-8000-000000000401'::uuid,'00000000-0000-4000-8000-000000000102'::uuid,'00000000-0000-4000-8000-000000000403'::uuid,'https://ro.example.test/products');
INSERT INTO private.net_eu_tubifici1_d5_operator_sources(candidate_id,operator_legal_name,legal_source_url,factory_source_url,process_code,source_kind,factual_note,company_id,published_at)
 VALUES ('00000000-0000-4000-8000-000000000401'::uuid,'Synthetic Romania Tube Mill','https://ro.example.test/legal','https://ro.example.test/products','cold_formed_tubes_profiles','first_party','Synthetic operator evidence only','00000000-0000-4000-8000-000000000102'::uuid,now());
INSERT INTO public.network_data_assertions(id,entity_type,entity_id,field_path,source_type,ownership_type,review_state,source_reference,asserted_value,captured_at) VALUES
 ('00000000-0000-4000-8000-000000000601'::uuid,'company','00000000-0000-4000-8000-000000000102'::uuid,'eu_tube_factory_firstparty_observation','public_web','platform_curated','accepted','https://ro.example.test/products','{"source_level":"first_party_observed","manufacturer_confirmed":false,"specific_dimensions_verified":false,"process":"cold_formed_tubes_profiles"}'::jsonb,now()),
 ('00000000-0000-4000-8000-000000000602'::uuid,'company','00000000-0000-4000-8000-000000000102'::uuid,'eu_tube_factory_reconciled_operator','public_web','platform_curated','accepted','https://ro.example.test/products','{}'::jsonb,now());
DO $test$
BEGIN
 IF (SELECT count(*) FROM private.network_producer_structured_facts WHERE company_id='00000000-0000-4000-8000-000000000101'::uuid)<>3
 OR (SELECT count(*) FROM private.network_producer_structured_fact_events WHERE company_id='00000000-0000-4000-8000-000000000101'::uuid)<>3
 THEN RAISE EXCEPTION 'canonical trigger or event ledger failed'; END IF;
END;
$test$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000021',true);
DO $it$
DECLARE j jsonb;
BEGIN
 j:=public.netpro1b_access_state('00000000-0000-4000-8000-000000000011'::uuid);
 IF j->>'legacy_full_network'<>'false' OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(j->'modules') r WHERE r->>'module'='producers' AND r->>'italy'='true' AND r->>'europe'='false') THEN RAISE EXCEPTION 'Italy entitlement failed'; END IF;
 j:=public.netproducers2_directory('00000000-0000-4000-8000-000000000011'::uuid,'IT',NULL,NULL,ARRAY['EN 10219'],ARRAY['S355J2H'],NULL,true,false,'documented',1,18);
 IF (j->>'total')::int<>1 OR j->>'exact_combination_confirmed'<>'false' OR j->>'manufacturer_confirmed'<>'false' OR j->'items'->0->>'id'<>'00000000-0000-4000-8000-000000000101' THEN RAISE EXCEPTION 'Italy directory filter failed'; END IF;
 j:=public.netproducers1_technical_claims('00000000-0000-4000-8000-000000000011'::uuid,ARRAY['00000000-0000-4000-8000-000000000101'::uuid,'00000000-0000-4000-8000-000000000102'::uuid]);
 IF (j->>'total')::int<>3 OR EXISTS(SELECT 1 FROM jsonb_array_elements(j->'items') r WHERE r->>'company_id'<>'00000000-0000-4000-8000-000000000101') THEN RAISE EXCEPTION 'Italy claim scope failed'; END IF;
 j:=public.netproducers1_catalog_index('00000000-0000-4000-8000-000000000011'::uuid,ARRAY['00000000-0000-4000-8000-000000000101'::uuid]);
 IF (j->>'total')::int<>1 THEN RAISE EXCEPTION 'catalog reader failed'; END IF;
 BEGIN PERFORM public.netpro1b_scoped_directory('00000000-0000-4000-8000-000000000011'::uuid,'producers','RO',NULL,1,18); RAISE EXCEPTION 'IT-to-RO directory was allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.net_eu_tubifici1_d5d_technical_claims('00000000-0000-4000-8000-000000000011'::uuid,'RO',ARRAY['00000000-0000-4000-8000-000000000102'::uuid]); RAISE EXCEPTION 'IT-to-RO claim was allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM 1 FROM private.network_producer_technical_claims; RAISE EXCEPTION 'private table read was allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$it$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000022',true);
DO $eu$
DECLARE j jsonb;
BEGIN
 j:=public.netpro1b_access_state('00000000-0000-4000-8000-000000000012'::uuid);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(j->'modules') r WHERE r->>'module'='producers' AND r->>'italy'='true' AND r->>'europe'='true') THEN RAISE EXCEPTION 'EU includes Italy failed'; END IF;
 j:=public.netpro1b_scoped_directory('00000000-0000-4000-8000-000000000012'::uuid,'producers','RO',NULL,1,18);
 IF (j->>'total')::int<>1 OR j->'items'->0->>'id'<>'00000000-0000-4000-8000-000000000102' THEN RAISE EXCEPTION 'Romania directory failed'; END IF;
 j:=public.net_eu_tubifici1_d5d_technical_claims('00000000-0000-4000-8000-000000000012'::uuid,'RO',ARRAY['00000000-0000-4000-8000-000000000101'::uuid,'00000000-0000-4000-8000-000000000102'::uuid]);
 IF (j->>'total')::int<>2 OR EXISTS(SELECT 1 FROM jsonb_array_elements(j->'items') r WHERE r->>'company_id'<>'00000000-0000-4000-8000-000000000102') THEN RAISE EXCEPTION 'Romania evidence closure failed'; END IF;
END;
$eu$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000023',true);
DO $free$
BEGIN
 BEGIN PERFORM public.netpro1b_scoped_directory('00000000-0000-4000-8000-000000000013'::uuid,'producers','IT',NULL,1,18); RAISE EXCEPTION 'free directory was allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.netproducers1_catalog_index('00000000-0000-4000-8000-000000000011'::uuid,ARRAY['00000000-0000-4000-8000-000000000101'::uuid]); RAISE EXCEPTION 'cross-tenant catalog was allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.netpro1b_access_state('00000000-0000-4000-8000-000000000011'::uuid); RAISE EXCEPTION 'cross-tenant access was allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$free$;
RESET ROLE;

-- Producer moderation wins over first-party observation.
UPDATE private.network_producer_structured_facts SET producer_review='removed' WHERE source_claim_id='00000000-0000-4000-8000-000000000502'::uuid;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000021',true);
DO $moderation$
DECLARE j jsonb;
BEGIN
 j:=public.netproducers1_technical_claims('00000000-0000-4000-8000-000000000011'::uuid,ARRAY['00000000-0000-4000-8000-000000000101'::uuid]);
 IF (j->>'total')::int<>2 THEN RAISE EXCEPTION 'removed claim not excluded'; END IF;
 j:=public.netproducers2_directory('00000000-0000-4000-8000-000000000011'::uuid,'IT',NULL,NULL,ARRAY['EN 10219'],ARRAY['S355J2H'],NULL,true,false,'documented',1,18);
 IF (j->>'total')::int<>0 THEN RAISE EXCEPTION 'removed grade matched'; END IF;
END;
$moderation$;
RESET ROLE;
INSERT INTO public.organization_product_entitlement_events(organization_id,product_key,event_type,effective_at,event_order) VALUES ('00000000-0000-4000-8000-000000000011'::uuid,'network_pro_producers_it','revoked',now(),3);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000021',true);
DO $revoke$
BEGIN
 BEGIN PERFORM public.netproducers1_technical_claims('00000000-0000-4000-8000-000000000011'::uuid,ARRAY['00000000-0000-4000-8000-000000000101'::uuid]); RAISE EXCEPTION 'revoked entitlement still allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$revoke$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $anonymous$
BEGIN
 BEGIN PERFORM public.netpro1b_access_state('00000000-0000-4000-8000-000000000011'::uuid); RAISE EXCEPTION 'anonymous RPC was allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$anonymous$;
RESET ROLE;
SELECT 'SUPER_AI1_B2A1_FIXTURE_ACCEPTANCE_PASS' AS marker;
