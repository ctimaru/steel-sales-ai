-- Only executed after the guarded disposable rehearsal installation.
DO $verify$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM sss_b2a_after WHERE checked=28 AND present=28 AND missing=0 AND drift=0 AND structurally_ready) THEN
   RAISE EXCEPTION '28-point structural inventory failed';
 END IF;
 IF EXISTS (
   SELECT 1 FROM (VALUES ('private.network_producer_catalog_links',11,9,0,0),('private.network_producer_technical_claims',10,10,2,1),('private.network_producer_auto1_sources',16,11,1,0),('private.network_producer_auto1_candidates',14,10,1,0),('private.network_producer_auto1_product_pages',20,13,2,0),('private.network_producer_structured_facts',23,14,1,0),('private.network_producer_structured_fact_events',6,4,0,1),('private.network_producer_pdf_size_rows',17,14,1,0),('private.net_eu_tubifici1_identity_evidence',16,10,2,0),('private.net_eu_tubifici1_manufacturing_proofs',12,13,0,0),('private.net_eu_tubifici1_publication_ledger',6,5,0,0),('private.net_eu_tubifici1_d5_operator_sources',15,12,1,0)) e(name,cols,cons,idx,trg)
   LEFT JOIN pg_class c ON c.oid=to_regclass(e.name)
   WHERE c.oid IS NULL OR NOT c.relrowsecurity OR pg_get_userbyid(c.relowner)<>'postgres'
     OR (SELECT count(*) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)<>e.cols
     OR (SELECT count(*) FROM pg_constraint k WHERE k.conrelid=c.oid)<>e.cons
     OR (SELECT count(*) FROM pg_index i WHERE i.indrelid=c.oid AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid=i.indexrelid AND k.conrelid=c.oid))<>e.idx
     OR (SELECT count(*) FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal AND t.tgenabled='O')<>e.trg
     OR EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r
          CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) priv
          WHERE has_table_privilege(r,c.oid,priv))
 ) THEN RAISE EXCEPTION 'private table contract failed'; END IF;
 IF EXISTS (
   SELECT 1 FROM (VALUES ('private.netpro1b_europe_country(text)','50683aba38557125f6b3d8dd92f60608','i',false,true),('private.netpro1b_module_role(text)','38885f6a2f29f379f9aca6467b23733c','i',false,true),('private.netpro1b_allowed_for(uuid,text,text)','6cb56d82f27e3164fffc4e23a96dc6b9','s',true,true),('private.netpro1b_access_state_impl(uuid)','12700fbff7a44ab466303df74263f650','s',true,true),('private.netpro1b_scoped_directory_impl(uuid,text,text,text,integer,integer)','8ba629c8de08fe99e3001bcf1acf6d53','s',true,true),('private.netproducers2_norm_standard(text)','a63cef086a14438847cba4bf9c9f66b1','i',false,false),('private.netproducers2_norm_value(text,text)','d89188b0c1fda1277e17aca370acd743','i',false,false),('private.netproducers2_evidence_impl(text)','001f9ef47bf40e388f78a0fa2a88673e','s',true,false),('private.netproducers2_directory_impl(uuid,text,text,text[],text[],text[],text,boolean,boolean,text,integer,integer)','ec4865b884c8956b9e958e158756893b','s',true,true),('private.netproducers1_technical_claims_impl(uuid,uuid[])','565046afea97af7baa92557d668cbe5e','s',true,true),('private.net_eu_tubifici1_c2_factory_claims_impl(uuid,text,uuid[])','6f263774b0d78fc2a69dd591e40d4ec3','s',true,true),('private.net_eu_tubifici1_d5d_technical_claims_impl(uuid,text,uuid[])','85b2c67558dfa1fcbf2a2011518b7903','s',true,true),('private.netproducers1_catalog_index_impl(uuid,uuid[])','15b277d8907bbc630caa2e5c81ab38df','s',true,true),('private.netproducers1_structure_dimension(text)','2e71bca3d25298fdf8d5f4f4fd4815e7','i',false,false),('private.netproducers1_structured_sync_claim(uuid)','65a406c22449b457599d0e7f41cb5802','v',true,false),('private.netproducers1_structured_claim_trigger()','7fc3c4ac1cf045006149da71fa05f308','v',true,false),('private.netproducers1_structured_events_immutable()','bc294c01d1d7347c8e8bb9c7196b232f','v',false,false),('public.netpro1b_access_state(uuid)','52f27a27ec84c5155c0d48b33adc5734','s',false,true),('public.netpro1b_scoped_directory(uuid,text,text,text,integer,integer)','7be3df2b9d6dd1fe17e3d56870c6a1ca','s',false,true),('public.netproducers2_directory(uuid,text,text,text[],text[],text[],text,boolean,boolean,text,integer,integer)','f6db17bacc44a63c963367d310a29f2f','s',false,true),('public.netproducers1_technical_claims(uuid,uuid[])','8500ca327efd873ed659a56346081db9','s',false,true),('public.net_eu_tubifici1_d5d_technical_claims(uuid,text,uuid[])','3b1d3a0e65037c5d4e060c9c5c3d163e','s',false,true),('public.netproducers1_catalog_index(uuid,uuid[])','b6758303962107676b30e971116bbe28','s',false,true)) e(signature,body_hash,vol,definer,auth_exec)
   LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
   WHERE p.oid IS NULL OR md5(p.prosrc)<>e.body_hash OR p.provolatile::text<>e.vol
     OR p.prosecdef<>e.definer OR p.proconfig IS DISTINCT FROM ARRAY['search_path=""']
     OR pg_get_userbyid(p.proowner)<>'postgres'
     OR has_function_privilege('authenticated',p.oid,'EXECUTE') IS DISTINCT FROM e.auth_exec
     OR has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('service_role',p.oid,'EXECUTE')
 ) THEN RAISE EXCEPTION 'routine fingerprint or ACL failed'; END IF;
 IF EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r
  CROSS JOIN unnest(ARRAY['USAGE','SELECT','UPDATE']) priv
  WHERE has_sequence_privilege(r,'private.network_producer_structured_fact_events_id_seq',priv))
 THEN RAISE EXCEPTION 'sequence privilege drift'; END IF;
END;
$verify$;
