-- SUPER-AI1.B.2.A.3 — read-only metadata snapshot, no business rows.
-- Adapter must verify staging project/TLS and use one explicit read-only session.
WITH expected_tables(name,cols,cons,idx,trg) AS (VALUES
 ('private.network_producer_catalog_links',11,9,0,0),
 ('private.network_producer_technical_claims',10,10,2,1),
 ('private.network_producer_auto1_sources',16,11,1,0),
 ('private.network_producer_auto1_candidates',14,10,1,0),
 ('private.network_producer_auto1_product_pages',20,13,2,0),
 ('private.network_producer_structured_facts',23,14,1,0),
 ('private.network_producer_structured_fact_events',6,4,0,1),
 ('private.network_producer_pdf_size_rows',17,14,1,0),
 ('private.net_eu_tubifici1_identity_evidence',16,10,2,0),
 ('private.net_eu_tubifici1_manufacturing_proofs',12,13,0,0),
 ('private.net_eu_tubifici1_publication_ledger',6,5,0,0),
 ('private.net_eu_tubifici1_d5_operator_sources',15,12,1,0)
), expected_routines(signature,body_hash,vol,definer,auth_exec) AS (VALUES
 ('private.netpro1b_europe_country(text)','50683aba38557125f6b3d8dd92f60608','i',false,true),
 ('private.netpro1b_module_role(text)','38885f6a2f29f379f9aca6467b23733c','i',false,true),
 ('private.netpro1b_allowed_for(uuid,text,text)','6cb56d82f27e3164fffc4e23a96dc6b9','s',true,true),
 ('private.netpro1b_access_state_impl(uuid)','12700fbff7a44ab466303df74263f650','s',true,true),
 ('private.netpro1b_scoped_directory_impl(uuid,text,text,text,integer,integer)','8ba629c8de08fe99e3001bcf1acf6d53','s',true,true),
 ('private.netproducers2_norm_standard(text)','a63cef086a14438847cba4bf9c9f66b1','i',false,false),
 ('private.netproducers2_norm_value(text,text)','d89188b0c1fda1277e17aca370acd743','i',false,false),
 ('private.netproducers2_evidence_impl(text)','001f9ef47bf40e388f78a0fa2a88673e','s',true,false),
 ('private.netproducers2_directory_impl(uuid,text,text,text[],text[],text[],text,boolean,boolean,text,integer,integer)','ec4865b884c8956b9e958e158756893b','s',true,true),
 ('private.netproducers1_technical_claims_impl(uuid,uuid[])','565046afea97af7baa92557d668cbe5e','s',true,true),
 ('private.net_eu_tubifici1_c2_factory_claims_impl(uuid,text,uuid[])','6f263774b0d78fc2a69dd591e40d4ec3','s',true,true),
 ('private.net_eu_tubifici1_d5d_technical_claims_impl(uuid,text,uuid[])','85b2c67558dfa1fcbf2a2011518b7903','s',true,true),
 ('private.netproducers1_catalog_index_impl(uuid,uuid[])','15b277d8907bbc630caa2e5c81ab38df','s',true,true),
 ('private.netproducers1_structure_dimension(text)','2e71bca3d25298fdf8d5f4f4fd4815e7','i',false,false),
 ('private.netproducers1_structured_sync_claim(uuid)','65a406c22449b457599d0e7f41cb5802','v',true,false),
 ('private.netproducers1_structured_claim_trigger()','7fc3c4ac1cf045006149da71fa05f308','v',true,false),
 ('private.netproducers1_structured_events_immutable()','bc294c01d1d7347c8e8bb9c7196b232f','v',false,false),
 ('public.netpro1b_access_state(uuid)','52f27a27ec84c5155c0d48b33adc5734','s',false,true),
 ('public.netpro1b_scoped_directory(uuid,text,text,text,integer,integer)','7be3df2b9d6dd1fe17e3d56870c6a1ca','s',false,true),
 ('public.netproducers2_directory(uuid,text,text,text[],text[],text[],text,boolean,boolean,text,integer,integer)','f6db17bacc44a63c963367d310a29f2f','s',false,true),
 ('public.netproducers1_technical_claims(uuid,uuid[])','8500ca327efd873ed659a56346081db9','s',false,true),
 ('public.net_eu_tubifici1_d5d_technical_claims(uuid,text,uuid[])','3b1d3a0e65037c5d4e060c9c5c3d163e','s',false,true),
 ('public.netproducers1_catalog_index(uuid,uuid[])','b6758303962107676b30e971116bbe28','s',false,true)
), base_columns(relation,column_name,expected_type,expected_required) AS (VALUES
 ('public.network_companies','archived_at','timestamp with time zone',false),
 ('public.network_companies','country_code','text',true),
 ('public.network_companies','id','uuid',true),
 ('public.network_companies','legal_name','text',true),
 ('public.network_companies','publication_status','text',true),
 ('public.network_companies','trading_name','text',false),
 ('public.network_companies','website_domain','text',false),
 ('public.network_companies','website_url','text',false),
 ('public.network_company_discovery_candidates','id','uuid',true),
 ('public.network_company_discovery_runs','id','uuid',true),
 ('public.network_company_products','company_id','uuid',true),
 ('public.network_company_products','product_family_id','uuid',true),
 ('public.network_company_products','relationship_type','text',true),
 ('public.network_company_role_assignments','company_id','uuid',true),
 ('public.network_company_role_assignments','role_id','uuid',true),
 ('public.network_company_roles','canonical_key','text',true),
 ('public.network_company_roles','id','uuid',true),
 ('public.network_company_roles','status','text',true),
 ('public.network_data_assertions','asserted_value','jsonb',true),
 ('public.network_data_assertions','captured_at','timestamp with time zone',true),
 ('public.network_data_assertions','entity_id','uuid',true),
 ('public.network_data_assertions','entity_type','text',true),
 ('public.network_data_assertions','field_path','text',true),
 ('public.network_data_assertions','id','uuid',true),
 ('public.network_data_assertions','ownership_type','text',true),
 ('public.network_data_assertions','review_state','text',true),
 ('public.network_data_assertions','source_reference','text',true),
 ('public.network_data_assertions','source_type','text',true),
 ('public.network_facilities','archived_at','timestamp with time zone',false),
 ('public.network_facilities','company_id','uuid',true),
 ('public.network_facilities','country_code','text',true),
 ('public.network_facilities','publication_status','text',true),
 ('public.network_facilities','region','text',false),
 ('public.network_product_families','canonical_key','text',true),
 ('public.network_product_families','id','uuid',true),
 ('public.network_product_families','status','text',true),
 ('public.organization_memberships','organization_id','uuid',true),
 ('public.organization_memberships','status','text',true),
 ('public.organization_memberships','user_id','uuid',true),
 ('public.organization_product_entitlement_events','effective_at','timestamp with time zone',true),
 ('public.organization_product_entitlement_events','event_order','bigint',true),
 ('public.organization_product_entitlement_events','event_type','text',true),
 ('public.organization_product_entitlement_events','expires_at','timestamp with time zone',false),
 ('public.organization_product_entitlement_events','organization_id','uuid',true),
 ('public.organization_product_entitlement_events','product_key','text',true),
 ('public.organizations','id','uuid',true),
 ('public.organizations','onboarding_status','text',true),
 ('public.platform_user_roles','role','text',true),
 ('public.platform_user_roles','status','text',true),
 ('public.platform_user_roles','user_id','uuid',true)
), helpers(signature,body_hash) AS (VALUES
 ('auth.uid()','cdef18c69c4f4cbbced2eaf81e628b49'),
 ('private.is_platform_superadmin()','ffb06535df004d784f6b6f582773bb8f'),
 ('private.pa1_3_network_access_allowed_for(uuid)','55a1fb7056ee7f36826fdb9b2fb4ed03')
), t AS (
 SELECT c.oid IS NOT NULL AS present, coalesce(
   c.relkind='r' AND c.relrowsecurity AND NOT c.relforcerowsecurity AND pg_get_userbyid(c.relowner)='postgres'
   AND (SELECT count(*) FROM pg_policy p WHERE p.polrelid=c.oid)=0
   AND (SELECT count(*) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)=e.cols
   AND (SELECT count(*) FROM pg_constraint k WHERE k.conrelid=c.oid)=e.cons
   AND (SELECT count(*) FROM pg_index i WHERE i.indrelid=c.oid AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid=i.indexrelid AND k.conrelid=c.oid))=e.idx
   AND (SELECT count(*) FROM pg_trigger g WHERE g.tgrelid=c.oid AND NOT g.tgisinternal)=e.trg
   AND (SELECT count(*) FROM pg_trigger g WHERE g.tgrelid=c.oid AND NOT g.tgisinternal AND g.tgenabled='O')=e.trg
   AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r
      CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) priv
      WHERE has_table_privilege(r,c.oid,priv)),false) AS ok
 FROM expected_tables e LEFT JOIN pg_class c ON c.oid=to_regclass(e.name)
), f AS (
 SELECT p.oid IS NOT NULL AS present, coalesce(md5(p.prosrc)=e.body_hash AND p.provolatile::text=e.vol
   AND p.prosecdef=e.definer AND p.proconfig=ARRAY['search_path=""']
   AND pg_get_userbyid(p.proowner)='postgres'
   AND has_function_privilege('authenticated',p.oid,'EXECUTE')=e.auth_exec
   AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
   AND NOT has_function_privilege('service_role',p.oid,'EXECUTE'),false) AS ok
 FROM expected_routines e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
), b AS (
 SELECT count(*) FILTER(WHERE c.relrowsecurity IS DISTINCT FROM true OR format_type(a.atttypid,a.atttypmod) IS DISTINCT FROM e.expected_type
    OR a.attnotnull IS DISTINCT FROM e.expected_required)::int AS bad
 FROM base_columns e LEFT JOIN pg_class c ON c.oid=to_regclass(e.relation)
 LEFT JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname=e.column_name AND a.attnum>0 AND NOT a.attisdropped
), h AS (
 SELECT count(*) FILTER(WHERE md5(p.prosrc) IS DISTINCT FROM e.body_hash)::int AS bad
 FROM helpers e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
), seq AS (
 SELECT c.oid IS NOT NULL AS present,coalesce(c.relkind='S' AND pg_get_userbyid(c.relowner)='postgres'
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r
 CROSS JOIN unnest(ARRAY['USAGE','SELECT','UPDATE']) priv WHERE has_sequence_privilege(r,c.oid,priv)),false) AS ok
 FROM (SELECT to_regclass('private.network_producer_structured_fact_events_id_seq') AS oid) s LEFT JOIN pg_class c ON c.oid=s.oid
)
SELECT jsonb_build_object(
 'contract','super-ai1-b2a3-catalog-v1',
 'tables_present',(SELECT count(*)::int FROM t WHERE present),
 'tables_bad',(SELECT count(*)::int FROM t WHERE present AND NOT ok),
 'routines_present',(SELECT count(*)::int FROM f WHERE present),
 'routines_bad',(SELECT count(*)::int FROM f WHERE present AND NOT ok),
 'base_bad',(SELECT bad FROM b),'helpers_bad',(SELECT bad FROM h),
 'sequence_present',(SELECT present FROM seq),'sequence_ok',(SELECT ok FROM seq),
 'private_usage',has_schema_privilege('authenticated','private','USAGE')
) AS state;
