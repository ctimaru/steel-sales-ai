-- Execute the actual candidate, not a mock of the function.
DO $test$
DECLARE
  batch jsonb;
  preview jsonb;
  result jsonb;
  item jsonb;
  bad jsonb;
  v text;
  role_name text;
BEGIN
  SELECT jsonb_agg(jsonb_build_object(
    'domain',d,'website','https://'||d||'/',
    'gers_id',('00000000-0000-4000-8000-'||lpad(n::text,12,'0')),
    'source_dataset','Fixture','source_license','CDLA-Permissive-2.0',
    'source_release','2026-11-18.0','country_hint','DE',
    'category_hint','metal_fabricator','discovery_longitude',11,
    'discovery_latitude',50,'discovery_confidence',0.95,'status','research_only'
  ) ORDER BY n) INTO batch
  FROM unnest(ARRAY['fresh.example','other.example','existing.example',
    'group.example','de.group.example','seed.example','x.blocked.example',
    'rights.example','revoked.example','italian.example','foo.jimdo.com',
    'root.example','sub.root.example']) WITH ORDINALITY AS a(d,n);

  FOR role_name IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
    IF has_table_privilege(role_name,'private.net_de_overture_leads','SELECT')
       OR has_table_privilege(role_name,'private.net_de_overture_leads','INSERT')
       OR has_function_privilege(role_name,'private.net_de_overture1_intake(jsonb,boolean)','EXECUTE')
       OR has_function_privilege(role_name,'private.net_de_overture1_reconcile(text[])','EXECUTE') THEN
      RAISE EXCEPTION 'ACL regression for %',role_name;
    END IF;
  END LOOP;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='private.net_de_overture_leads'::regclass) THEN
    RAISE EXCEPTION 'RLS missing';
  END IF;

  preview:=private.net_de_overture1_intake(batch);
  IF (preview->>'eligible_for_private_queue')::int<>2 OR (preview->>'new_private_leads')::int<>0
     OR EXISTS(SELECT 1 FROM private.net_de_overture_leads) THEN
    RAISE EXCEPTION 'Preview incorrect: %',preview;
  END IF;
  FOR v IN SELECT unnest(ARRAY['canonical_de','cross_country_identity_hold','related_domain_hold',
    'existing_private_seed','suppressed','held_rights','existing_discovery','hosted_or_directory_hold']) LOOP
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(preview->'decisions') d WHERE d->>'disposition'=v) THEN
      RAISE EXCEPTION 'Missing disposition %',v;
    END IF;
  END LOOP;
  result:=private.net_de_overture1_intake(batch,true);
  IF (result->>'new_private_leads')::int<>2 OR (result->>'published')::int<>0
     OR (SELECT count(*) FROM private.net_de_overture_leads)<>2 THEN
    RAISE EXCEPTION 'Commit incorrect: %',result;
  END IF;
  IF (private.net_de_overture1_intake(batch,true)->>'new_private_leads')::int<>0 THEN
    RAISE EXCEPTION 'Replay not idempotent';
  END IF;
  item:=batch->0;
  bad:=item||jsonb_build_object('domain','different.example','website','https://different.example/');
  result:=private.net_de_overture1_intake(jsonb_build_array(bad),true);
  IF (result->>'new_private_leads')::int<>0
     OR result#>>'{decisions,0,disposition}'<>'gers_identity_hold' THEN
    RAISE EXCEPTION 'GERS conflict not held: %',result;
  END IF;
  FOR bad IN SELECT x FROM (VALUES
    (item||'{"country_hint":"RO"}'::jsonb),
    (item||'{"source_license":"unknown"}'::jsonb),
    (item||'{"source_release":"2999-01-01.0"}'::jsonb),
    (item||'{"website":"http://fresh.example/"}'::jsonb),
    (item||'{"discovery_longitude":99}'::jsonb),
    (item||'{"domain":"x..example"}'::jsonb),
    (item||'{"discovery_confidence":0.1}'::jsonb),
    (item||'{"status":"published"}'::jsonb),
    (item||'{"gers_id":"invalid"}'::jsonb)
  ) AS t(x) LOOP
    BEGIN
      PERFORM private.net_de_overture1_intake(jsonb_build_array(bad),true);
      RAISE EXCEPTION 'invalid item accepted';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM='invalid item accepted' THEN RAISE; END IF;
    END;
  END LOOP;
  BEGIN
    PERFORM private.net_de_overture1_intake(jsonb_build_array(item,item),true);
    RAISE EXCEPTION 'duplicate batch accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='duplicate batch accepted' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM public.network_companies)<>2 OR
     (SELECT count(*) FROM private.network_web_research_seeds)<>1 OR
     (SELECT count(*) FROM private.net_de_overture_leads)<>2 THEN
    RAISE EXCEPTION 'unexpected side effect';
  END IF;
  RAISE NOTICE 'DE_B_PASS: ACL/RLS, preview, commit, replay, suppression, foreign/group, rights, GERS, invalid items, no public writes';
END;
$test$;
