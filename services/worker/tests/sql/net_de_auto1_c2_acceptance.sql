-- Run after actual B migration, B acceptance and C2 candidate on disposable DB.
DO $test$
DECLARE
  batch jsonb; x jsonb; claim jsonb; item jsonb; token uuid; d text;
  supported jsonb; n integer;
BEGIN
  SELECT jsonb_agg(jsonb_build_object('domain',t.d,'website','https://'||t.d||'/',
    'gers_id',('10000000-0000-4000-8000-'||lpad(i::text,12,'0')),
    'source_dataset','Fixture','source_license','CDLA-Permissive-2.0',
    'source_release','2026-11-18.0','country_hint','DE',
    'category_hint','metal_fabricator','discovery_longitude',11,'discovery_latitude',50,
    'discovery_confidence',0.95,'status','research_only') ORDER BY i)
  INTO batch FROM unnest(ARRAY['a-de-cycle.example','b-de-cycle.example',
    'c-de-cycle.example','d-de-cycle.example','e-de-cycle.example']) WITH ORDINALITY t(d,i);
  x:=private.net_de_overture1_intake(batch,true);
  IF (x->>'new_private_leads')::int<>5 THEN RAISE EXCEPTION 'fixture B intake failed: %',x; END IF;
  -- Keep B acceptance's two unrelated synthetic rows out of cycle scheduling.
  INSERT INTO private.net_de_review_jobs(domain,state)
    SELECT canonical_domain,'held' FROM private.net_de_overture_leads
    WHERE canonical_domain IN ('fresh.example','other.example');
  -- New global suppression after staging must prevent even a fetch.
  INSERT INTO public.network_netfast3_suppressed_domains VALUES ('a-de-cycle.example');
  claim:=private.net_de_cycle_claim(6);
  IF claim->>'status'<>'disabled' OR (claim->>'claimed')::int<>0 THEN
    RAISE EXCEPTION 'default policy unsafe: %',claim;
  END IF;
  IF has_table_privilege('service_role','private.net_de_review_jobs','SELECT')
     OR has_function_privilege('service_role','private.net_de_cycle_claim(integer)','EXECUTE')
     OR has_function_privilege('anon','private.net_de_cycle_record(text,uuid,jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','private.net_de_cycle_record(text,uuid,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'ACL regression';
  END IF;

  UPDATE private.net_de_cycle_policy SET enabled=true,authorized_until=clock_timestamp()+interval '1 day',
    batch_cap=2,daily_cap=2 WHERE singleton;
  claim:=private.net_de_cycle_claim(6);
  IF (claim->>'claimed')::int<>2 OR (claim->>'published')::int<>0
     OR (SELECT state FROM private.net_de_review_jobs WHERE domain='a-de-cycle.example')<>'held' THEN
    RAISE EXCEPTION 'claim/suppression incorrect: %',claim;
  END IF;
  IF private.net_de_cycle_claim(6)->>'status'<>'daily_cap' THEN RAISE EXCEPTION 'quota not enforced'; END IF;
  item:=claim->'items'->0; d:=item->>'domain'; token:=(item->>'lease_token')::uuid;
  BEGIN
    PERFORM private.net_de_cycle_record(d,gen_random_uuid(),'{"outcome":"source_unreachable"}');
    RAISE EXCEPTION 'accepted stale token';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM='accepted stale token' THEN RAISE; END IF; END;
  supported:=jsonb_build_object('outcome','supported','legal_name','Muster Stahl GmbH',
    'role','trader_distributor','country_code','DE','source_url','https://'||d||'/produkte',
    'impressum_source_url','https://'||d||'/impressum','terms_checked',false,'terms_source_url',NULL,
    'restriction_detected',false,'rights_attested',false,'publication_eligible',false);
  BEGIN
    PERFORM private.net_de_cycle_record(d,token,supported||'{"publication_eligible":true}');
    RAISE EXCEPTION 'accepted publication';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM='accepted publication' THEN RAISE; END IF; END;
  BEGIN
    PERFORM private.net_de_cycle_record(d,token,supported||'{"source_url":"https://elsewhere.example/"}');
    RAISE EXCEPTION 'accepted offsite';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM='accepted offsite' THEN RAISE; END IF; END;
  x:=private.net_de_cycle_record(d,token,supported);
  IF x->>'state'<>'evidence_supported' OR x->'publication_eligible'<>'false'::jsonb THEN
    RAISE EXCEPTION 'evidence record failed: %',x;
  END IF;
  BEGIN
    PERFORM private.net_de_cycle_record(d,token,supported);
    RAISE EXCEPTION 'accepted replay';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM='accepted replay' THEN RAISE; END IF; END;

  item:=claim->'items'->1; d:=item->>'domain'; token:=(item->>'lease_token')::uuid;
  x:=private.net_de_cycle_record(d,token,'{"outcome":"source_unreachable"}');
  IF x->>'state'<>'retry' OR (SELECT due_at FROM private.net_de_review_jobs WHERE domain=d)<clock_timestamp()+interval '23 hours' THEN
    RAISE EXCEPTION 'backoff failed: %',x;
  END IF;
  -- In this isolated fixture only, advance ledger/queue time to simulate later days.
  FOR n IN 2..4 LOOP
    UPDATE private.net_de_review_attempts SET claimed_at=clock_timestamp()-interval '2 days';
    UPDATE private.net_de_review_jobs SET due_at=clock_timestamp()-interval '1 hour' WHERE domain=d;
    claim:=private.net_de_cycle_claim(1);
    item:=claim->'items'->0;
    IF item->>'domain'<>d THEN RAISE EXCEPTION 'retry scheduling failed: %',claim; END IF;
    x:=private.net_de_cycle_record(d,(item->>'lease_token')::uuid,'{"outcome":"source_unreachable"}');
    IF n=4 AND x->>'state'<>'exhausted' THEN RAISE EXCEPTION 'retry not exhausted'; END IF;
  END LOOP;
  UPDATE private.net_de_review_attempts SET claimed_at=clock_timestamp()-interval '2 days';
  claim:=private.net_de_cycle_claim(1); item:=claim->'items'->0; d:=item->>'domain';
  UPDATE private.net_de_review_jobs SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE domain=d;
  claim:=private.net_de_cycle_claim(1);
  IF (SELECT state FROM private.net_de_review_jobs WHERE domain=d)<>'retry'
    OR (SELECT outcome FROM private.net_de_review_attempts a WHERE a.token=(item->>'lease_token')::uuid)<>'lease_expired' THEN
    RAISE EXCEPTION 'expired lease recovery failed';
  END IF;
  item:=claim->'items'->0;
  IF item IS NOT NULL THEN
    d:=item->>'domain';
    INSERT INTO public.network_netfast3_suppressed_domains VALUES(d);
    x:=private.net_de_cycle_record(d,(item->>'lease_token')::uuid,'{"outcome":"insufficient_evidence"}');
    IF x->>'state'<>'held' THEN RAISE EXCEPTION 'late suppression not rechecked'; END IF;
  END IF;
  IF (SELECT count(*) FROM public.network_companies)<>2 OR (SELECT count(*) FROM private.network_web_research_seeds)<>1 THEN
    RAISE EXCEPTION 'public or existing seed side effect';
  END IF;
  RAISE NOTICE 'DE_C2_PASS: default-off, ACL, quota, suppression recheck, lease replay, backoff, exhaustion, evidence-only, expired claims';
END;
$test$;
