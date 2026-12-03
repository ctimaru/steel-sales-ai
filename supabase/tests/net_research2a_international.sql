-- NET-RESEARCH2.A synthetic SQL acceptance; transaction leaves no rows.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
BEGIN
  IF has_function_privilege('anon','public.net_research2_queue(integer)','EXECUTE')
    OR has_function_privilege('authenticated','public.net_research2_queue(integer)','EXECUTE')
    OR has_function_privilege('anon','public.net_research2_record(uuid,timestamptz,text,text,text,jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','public.net_research2_record(uuid,timestamptz,text,text,text,jsonb)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.net_research2_queue(integer)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.net_research2_record(uuid,timestamptz,text,text,text,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'international RPC grants failed';
  END IF;
  PERFORM set_config('request.jwt.claim.role','authenticated',true);
  BEGIN
    PERFORM public.net_research2_queue(5);
    RAISE EXCEPTION 'nonservice queue invocation allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.net_research2_record('00000000-0000-0000-0000-000000000001',now(),'RO','metal.example','failed','{}');
    RAISE EXCEPTION 'nonservice record invocation allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$test$;

INSERT INTO public.network_companies(id,country_code,legal_name,website_url,website_domain,publication_status,archived_at) VALUES
 ('00000000-0000-0000-0000-000000000001','RO','Synthetic Romania','https://metal.example/','metal.example','published',NULL),
 ('00000000-0000-0000-0000-000000000002','DE','Synthetic Germany','https://werk.example/','werk.example','published',NULL),
 ('00000000-0000-0000-0000-000000000003','IT','Synthetic Italy','https://italy.example/','italy.example','published',NULL),
 ('00000000-0000-0000-0000-000000000004','FR','Archived','https://archived.example/','archived.example','published',now()),
 ('00000000-0000-0000-0000-000000000005','ES','Draft','https://draft.example/','draft.example','draft',NULL),
 ('00000000-0000-0000-0000-000000000006','PL','HTTP','http://plain.example/','plain.example','published',NULL),
 ('00000000-0000-0000-0000-000000000007','GB','Exhausted','https://retry.example/','retry.example','published',NULL),
 ('00000000-0000-0000-0000-000000000008','NL','Active lease','https://leased.example/','leased.example','published',NULL),
 ('00000000-0000-0000-0000-000000000009','BE','No domain','https://nodomain.example/',' ','published',NULL);
INSERT INTO private.network_company_research(company_id,status,attempts,leased_until) VALUES
 ('00000000-0000-0000-0000-000000000007','failed',3,NULL),
 ('00000000-0000-0000-0000-000000000008','queued',0,now()+interval '10 minutes');

DO $test$
DECLARE
  v_queue jsonb;
  v_item jsonb;
  v_claim timestamptz;
  v_reclaim timestamptz;
  v_result jsonb;
  v_profile jsonb;
  v_summary text := 'Carpenteria metallica che realizza componenti in acciaio per apparecchiature industriali, con taglio laser e saldatura.';
  v_ro uuid := '00000000-0000-0000-0000-000000000001';
  v_de uuid := '00000000-0000-0000-0000-000000000002';
BEGIN
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  v_queue := public.net_research2_queue(1);
  IF v_queue->>'contract' <> 'net-research2-queue-v1' OR jsonb_array_length(v_queue->'items') <> 1 THEN
    RAISE EXCEPTION 'queue cap or contract failed: %',v_queue;
  END IF;
  v_queue := v_queue->'items' || (public.net_research2_queue(25)->'items');
  IF jsonb_array_length(v_queue) <> 2
    OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_queue) i WHERE i->>'id'=v_ro::text AND i->>'country_code'='RO')
    OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_queue) i WHERE i->>'id'=v_de::text AND i->>'country_code'='DE') THEN
    RAISE EXCEPTION 'foreign filtering or lease isolation failed: %',v_queue;
  END IF;
  IF jsonb_array_length(public.net_research2_queue(25)->'items') <> 0 THEN
    RAISE EXCEPTION 'duplicate active claim';
  END IF;
  SELECT i INTO v_item FROM jsonb_array_elements(v_queue) i WHERE i->>'id'=v_ro::text;
  v_claim := (v_item->>'leased_until')::timestamptz;
  v_profile := jsonb_build_object('summary',v_summary,'source_urls',jsonb_build_array('https://metal.example:443/about','https://metal.example:80/products'),
    'products',jsonb_build_array('structuri metalice'),'revenue_band','10-50m','revenue_year',2024,
    'facts',jsonb_build_object('revenue',jsonb_build_object('quote','18 million lei')));
  BEGIN
    PERFORM public.net_research2_record(v_ro,v_claim,'IT','metal.example','researched',v_profile);
    RAISE EXCEPTION 'wrong country accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.net_research2_record(v_ro,v_claim,'RO','metal.example','researched',
      jsonb_set(v_profile,'{source_urls}','["https://external.example/about"]'));
    RAISE EXCEPTION 'external domain accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.net_research2_record(v_ro,v_claim,'RO','metal.example','researched',
      jsonb_set(v_profile,'{source_urls}','["https://metal.example:444/about"]'));
    RAISE EXCEPTION 'unsupported HTTPS port accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.net_research2_record(v_ro,v_claim,'RO','metal.example','researched',
      jsonb_set(v_profile,'{source_urls}','["https://metal.example:443@external.example/about"]'));
    RAISE EXCEPTION 'URL with userinfo accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.net_research2_record(v_ro,v_claim,'RO','metal.example','researched',
      jsonb_set(v_profile,'{source_urls}','["https://external.example:443/about"]'));
    RAISE EXCEPTION 'foreign domain with explicit port accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.net_research2_record(v_ro,v_claim,'RO','metal.example','researched',
      jsonb_set(v_profile,'{summary}',to_jsonb(v_summary||' Fatturato di 18 milioni di lei.')));
    RAISE EXCEPTION 'foreign monetary summary accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  UPDATE private.network_company_research SET leased_until=clock_timestamp()-interval '1 second' WHERE company_id=v_ro;
  BEGIN
    PERFORM public.net_research2_record(v_ro,v_claim,'RO','metal.example','researched',v_profile);
    RAISE EXCEPTION 'expired or superseded claim accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  v_queue := public.net_research2_queue(1);
  v_reclaim := ((v_queue->'items'->0)->>'leased_until')::timestamptz;
  IF v_reclaim IS NULL OR v_reclaim=v_claim OR (v_queue->'items'->0)->>'id'<>v_ro::text THEN
    RAISE EXCEPTION 'reclaim failed';
  END IF;
  v_result := public.net_research2_record(v_ro,v_reclaim,'RO','metal.example','researched',v_profile);
  IF v_result->>'status'<>'published' OR NOT EXISTS (
    SELECT 1 FROM private.network_company_research WHERE company_id=v_ro AND status='published'
      AND summary=v_summary AND revenue_band IS NULL AND revenue_year IS NULL AND NOT (facts ? 'revenue')
      AND leased_until IS NULL AND cardinality(source_urls)=2
      AND source_urls @> ARRAY['https://metal.example:443/about','https://metal.example:80/products']
  ) THEN RAISE EXCEPTION 'publication, financial suppression or lease completion failed'; END IF;
  BEGIN
    PERFORM public.net_research2_record(v_ro,v_reclaim,'RO','metal.example','researched',v_profile);
    RAISE EXCEPTION 'completed claim reused';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  UPDATE private.network_company_research SET researched_at=now()-interval '13 months' WHERE company_id=v_ro;
  v_queue := public.net_research2_queue(1);
  v_reclaim := ((v_queue->'items'->0)->>'leased_until')::timestamptz;
  IF v_reclaim IS NULL THEN RAISE EXCEPTION 'annual refresh not claimed'; END IF;
  v_result := public.net_research2_record(v_ro,v_reclaim,'RO','metal.example','researched',v_profile-'summary');
  IF v_result->>'status'<>'kept_published' OR NOT EXISTS (
    SELECT 1 FROM private.network_company_research WHERE company_id=v_ro AND summary=v_summary AND leased_until IS NULL
  ) THEN RAISE EXCEPTION 'refresh erased good summary'; END IF;
  v_queue := public.net_research1_queue(25,false);
  IF jsonb_array_length(v_queue->'items')<>1 OR (v_queue->'items'->0)->>'country_code' IS NOT NULL
     OR (v_queue->'items'->0)->>'id'<>'00000000-0000-0000-0000-000000000003' THEN
    RAISE EXCEPTION 'legacy Italian scope changed';
  END IF;
END
$test$;
ROLLBACK;
SELECT 'NET-RESEARCH2.A SQL acceptance passed' AS evidence;
