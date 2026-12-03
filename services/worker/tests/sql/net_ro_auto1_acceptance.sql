-- Disposable fixture + real guarded publisher + review SQL must already be loaded.
DO $$
BEGIN
 IF has_function_privilege('anon','public.net_ro_auto1_cycle(text,jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','public.net_ro_auto1_cycle(text,jsonb)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.net_ro_auto1_cycle(text,jsonb)','EXECUTE')
    OR has_table_privilege('service_role','private.net_ro_auto1_policy','UPDATE')
 THEN RAISE EXCEPTION 'cycle ACL failed'; END IF;
 IF (SELECT daily_crawl_cap FROM private.net_ro_auto1_policy WHERE singleton)<>5000
 THEN RAISE EXCEPTION 'Romania daily crawl cap must match Italy'; END IF;
 BEGIN
   UPDATE private.net_ro_auto1_policy SET daily_crawl_cap=5001 WHERE singleton;
   RAISE EXCEPTION 'crawl cap upper bound failed';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 IF (SELECT daily_publish_cap FROM private.net_ro_auto1_policy WHERE singleton)<>1000
 THEN RAISE EXCEPTION 'Romania daily cap must match Italy'; END IF;
 BEGIN
   UPDATE private.net_ro_auto1_policy SET daily_publish_cap=1001 WHERE singleton;
   RAISE EXCEPTION 'daily cap upper bound failed';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
END $$;
SET ROLE service_role;
DO $$
BEGIN
 IF public.net_ro_auto1_cycle('claim','{}')->>'status'<>'disabled'
 OR public.net_ro_auto1_cycle('release','{}')->>'status'<>'disabled'
 THEN RAISE EXCEPTION 'default must be disabled'; END IF;
END $$;
RESET ROLE;

INSERT INTO private.network_web_research_seeds(id,country_code,canonical_domain,display_name,proposed_role,source_url,research_id)
VALUES
 ('00000000-0000-4000-8000-000000000001','RO','ready.test','Ready hint','processor_service_provider','https://ready.test/','ready'),
 ('00000000-0000-4000-8000-000000000002','RO','held.test','Held hint','processor_service_provider','https://held.test/','held'),
 ('00000000-0000-4000-8000-000000000003','RO','retry.test','Retry hint','processor_service_provider','https://retry.test/','retry'),
 ('00000000-0000-4000-8000-000000000004','RO','duplicate.test','Duplicate hint','processor_service_provider','https://duplicate.test/','duplicate'),
 ('00000000-0000-4000-8000-000000000005','RO','suppressed.test','Suppressed hint','processor_service_provider','https://suppressed.test/','suppressed'),
 ('00000000-0000-4000-8000-000000000006','IT','italy.test','Italy hint','producer','https://italy.test/','italy');
INSERT INTO public.network_netfast3_suppressed_domains VALUES ('suppressed.test');
INSERT INTO public.network_companies(legal_name,country_code,website_domain,publication_status)
VALUES ('Duplicate SRL','IT','duplicate.test','published');
UPDATE private.net_ro_auto1_policy SET enabled=true,minimal_facts_attested=true,valid_until=now()+interval '1 day',
  daily_crawl_cap=3,daily_publish_cap=1,attestation_note='Synthetic fixture narrow factual attestation only';
SET ROLE service_role;
DO $$
DECLARE
 r jsonb;
 item jsonb;
 valid_payload jsonb;
 failed boolean:=false;
BEGIN
 r:=public.net_ro_auto1_cycle('claim','{"limit":50}');
 IF jsonb_array_length(r->'items')<>3 OR r->>'published'<>'0' THEN RAISE EXCEPTION 'claim scope/cap failed'; END IF;
 IF jsonb_array_length(public.net_ro_auto1_cycle('claim','{"limit":50}')->'items')<>0
 THEN RAISE EXCEPTION 'duplicate claim or daily cap failed'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(r->'items') LOOP
   IF item->>'domain'='ready.test' THEN
     valid_payload:=jsonb_build_object('seed_id',item->>'seed_id','lease_token',item->>'lease_token',
        'outcome','supported','legal_name','ATELIER READY SRL','role','processor_service_provider',
        'source_url','https://ready.test/about','terms_checked',true,'restriction_detected',false,
        'terms_source_url','https://ready.test/terms');
     BEGIN
       PERFORM public.net_ro_auto1_cycle('record',valid_payload||'{"source_url":"https://outside.test/"}');
     EXCEPTION WHEN raise_exception THEN
       IF SQLERRM<>'Invalid supported fact payload' THEN RAISE; END IF;
       failed:=true;
     END;
     IF NOT failed THEN RAISE EXCEPTION 'foreign source accepted'; END IF;
     IF public.net_ro_auto1_cycle('record',valid_payload)->>'status'<>'recorded'
     THEN RAISE EXCEPTION 'valid fact not recorded'; END IF;
     failed:=false;
     BEGIN
       PERFORM public.net_ro_auto1_cycle('record',valid_payload);
     EXCEPTION WHEN raise_exception THEN
       IF SQLERRM<>'Expired or invalid Romania lease' THEN RAISE; END IF;
       failed:=true;
     END;
     IF NOT failed THEN RAISE EXCEPTION 'lease replay accepted'; END IF;
   ELSIF item->>'domain'='held.test' THEN
     PERFORM public.net_ro_auto1_cycle('record',jsonb_build_object('seed_id',item->>'seed_id','lease_token',item->>'lease_token',
       'outcome','supported','legal_name','ATELIER HELD SRL','role','processor_service_provider',
       'source_url','https://held.test/about','terms_checked',true,'restriction_detected',true,
       'terms_source_url','https://held.test/terms'));
   ELSIF item->>'domain'='retry.test' THEN
     PERFORM public.net_ro_auto1_cycle('record',jsonb_build_object('seed_id',item->>'seed_id','lease_token',item->>'lease_token',
       'outcome','source_unreachable'));
   ELSE RAISE EXCEPTION 'noneligible claim';
   END IF;
 END LOOP;
 IF public.net_ro_auto1_cycle('release','{}')->>'status'<>'publication_disabled'
    OR EXISTS(SELECT 1 FROM public.network_companies WHERE country_code='RO')
 THEN RAISE EXCEPTION 'evidence-only mode published'; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.net_ro1_domain_verification_evidence
    WHERE canonical_domain='ready.test' AND rights_checked AND permissions_checked AND NOT published)
    OR EXISTS(SELECT 1 FROM private.net_ro1_domain_verification_evidence
      WHERE canonical_domain='held.test' AND (rights_checked OR permissions_checked OR published))
 THEN RAISE EXCEPTION 'rights check failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.net_ro_auto1_attempts a
   JOIN private.network_web_research_seeds s ON s.id=a.seed_id
   WHERE s.canonical_domain='retry.test' AND a.status='retry' AND a.attempts=1
     AND a.next_attempt_at BETWEEN now()+interval '23 hours' AND now()+interval '25 hours')
 THEN RAISE EXCEPTION 'retry backoff failed'; END IF;
END $$;
RESET ROLE;
UPDATE private.net_ro_auto1_policy SET publication_enabled=true;
SET ROLE service_role;
DO $$
DECLARE r jsonb;
BEGIN
 r:=public.net_ro_auto1_cycle('release','{}');
 IF r->>'published'<>'1' THEN RAISE EXCEPTION 'guarded publication failed: %',r; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.network_companies c
   JOIN private.network_ro14c_publication_links l ON l.company_id=c.id
   JOIN public.network_company_role_assignments ra ON ra.company_id=c.id
   WHERE c.website_domain='ready.test' AND c.country_code='RO'
   AND c.publication_status='published' AND c.claimed_status='unclaimed' AND c.verification_status='unverified'
   AND ra.is_primary AND l.publication_wave='NET-RO1-AUTO2')
 THEN RAISE EXCEPTION 'canonical readback failed'; END IF;
 IF EXISTS(SELECT 1 FROM public.network_companies WHERE website_domain='held.test')
 THEN RAISE EXCEPTION 'restricted facts published'; END IF;
 IF public.net_ro_auto1_cycle('release','{}')->>'status'<>'daily_cap' THEN RAISE EXCEPTION 'publication cap failed'; END IF;
 UPDATE public.network_companies SET archived_at=now() WHERE website_domain='ready.test';
 IF public.net_ro_auto1_cycle('release','{}')->>'status'<>'daily_cap' THEN RAISE EXCEPTION 'archive reset cap'; END IF;
END $$;
RESET ROLE;

UPDATE private.net_ro_auto1_policy SET daily_crawl_cap=10;
UPDATE private.net_ro_auto1_attempts SET next_attempt_at=now()-interval '1 minute'
 WHERE seed_id='00000000-0000-4000-8000-000000000003';
UPDATE private.net_ro1_domain_verification_evidence SET checked_at=now()-interval '2 days'
 WHERE canonical_domain='retry.test';
SET ROLE service_role;
DO $$
DECLARE r jsonb; item jsonb;
BEGIN
 r:=public.net_ro_auto1_cycle('claim','{"limit":50}');
 IF jsonb_array_length(r->'items')<>1 OR r->'items'->0->>'domain'<>'retry.test'
 THEN RAISE EXCEPTION 'retry selection failed: %',r; END IF;
 item:=r->'items'->0;
 PERFORM public.net_ro_auto1_cycle('record',jsonb_build_object('seed_id',item->>'seed_id',
   'lease_token',item->>'lease_token','outcome','source_unreachable'));
 IF NOT EXISTS(SELECT 1 FROM private.net_ro_auto1_attempts WHERE seed_id=(item->>'seed_id')::uuid
   AND status='retry' AND attempts=2 AND next_attempt_at BETWEEN now()+interval '71 hours' AND now()+interval '73 hours')
 THEN RAISE EXCEPTION 'second retry delay failed'; END IF;
 IF jsonb_array_length(public.net_ro_auto1_cycle('claim','{"limit":50}')->'items')<>0
 THEN RAISE EXCEPTION 'retry cooldown bypass'; END IF;
END $$;
RESET ROLE;
-- Capacity parity: use only synthetic data in the disposable database.
-- The earlier archived publication remains counted through its crosswalk.
UPDATE private.net_ro_auto1_policy SET daily_publish_cap=1000,daily_crawl_cap=100;
INSERT INTO public.network_companies(legal_name,country_code,website_domain,publication_status)
SELECT 'SYNTHETIC PRIOR '||g||' SRL','RO','prior-'||g||'.test','published'
FROM generate_series(1,970) g;
INSERT INTO private.network_web_research_seeds(country_code,canonical_domain,display_name,proposed_role,source_url,research_id)
SELECT 'RO','capacity-'||g||'.test','Capacity hint '||g,'processor_service_provider',
       'https://capacity-'||g||'.test/','capacity-'||g
FROM generate_series(1,30) g;
SET ROLE service_role;
DO $$
DECLARE r jsonb; item jsonb; domain_name text;
BEGIN
 r:=public.net_ro_auto1_cycle('claim','{"limit":30}');
 IF jsonb_array_length(r->'items')<>30 OR r->>'published'<>'0'
 THEN RAISE EXCEPTION 'capacity fixture claim failed: %',r; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(r->'items') LOOP
   domain_name:=item->>'domain';
   r:=public.net_ro_auto1_cycle('record',jsonb_build_object(
     'seed_id',item->>'seed_id','lease_token',item->>'lease_token','outcome','supported',
     'legal_name','SYNTHETIC '||replace(domain_name,'.test','')||' SRL',
     'role','processor_service_provider','source_url','https://'||domain_name||'/about',
     'terms_checked',true,'restriction_detected',false,'terms_source_url','https://'||domain_name||'/terms'));
   IF r->>'status'<>'recorded' OR r->>'published'<>'0'
   THEN RAISE EXCEPTION 'capacity fixture record failed: %',r; END IF;
 END LOOP;
 r:=public.net_ro_auto1_cycle('release','{}');
 IF r->>'published'<>'25' THEN RAISE EXCEPTION 'per-cycle cap failed: %',r; END IF;
 r:=public.net_ro_auto1_cycle('release','{}');
 IF r->>'published'<>'4' THEN RAISE EXCEPTION 'remaining daily budget failed: %',r; END IF;
 r:=public.net_ro_auto1_cycle('release','{}');
 IF r->>'status'<>'daily_cap' OR r->>'published'<>'0'
 THEN RAISE EXCEPTION '1000/day cap failed: %',r; END IF;
 IF (SELECT count(*) FROM public.network_companies WHERE country_code='RO' AND publication_status='published')<>1000
 OR (SELECT count(*) FROM private.net_ro1_domain_verification_evidence WHERE canonical_domain LIKE 'capacity-%' AND NOT published)<>1
 THEN RAISE EXCEPTION 'capacity publication readback failed'; END IF;
END $$;
RESET ROLE;
-- Capacity boundary: model earlier terminal claims with synthetic domains
-- and check two consecutive batches against one shared UTC daily quota.
UPDATE private.net_ro_auto1_policy
SET daily_crawl_cap=5000,publication_enabled=false WHERE singleton;
INSERT INTO private.network_web_research_seeds(country_code,canonical_domain,display_name,proposed_role,source_url,research_id)
SELECT 'RO','quota-prior-'||g||'.test','Prior quota fixture '||g,
 'processor_service_provider','https://quota-prior-'||g||'.test/','quota-prior-'||g
FROM generate_series(1,4949-(SELECT count(*)::integer FROM private.net_ro_auto1_crawl_log
 WHERE claimed_at>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')) g;
INSERT INTO private.net_ro_auto1_attempts(seed_id,attempts,status,last_attempt_at,last_outcome)
SELECT id,1,'terminal',now(),'insufficient_evidence'
FROM private.network_web_research_seeds WHERE research_id LIKE 'quota-prior-%';
INSERT INTO private.net_ro_auto1_crawl_log(lease_token,seed_id,claimed_at,finished_at,outcome)
SELECT gen_random_uuid(),id,now(),now(),'insufficient_evidence'
FROM private.network_web_research_seeds WHERE research_id LIKE 'quota-prior-%';
-- A prior-day attempt must not consume today's quota.
INSERT INTO private.net_ro_auto1_crawl_log(lease_token,seed_id,claimed_at,finished_at,outcome)
SELECT gen_random_uuid(),id,now()-interval '1 day',now()-interval '1 day','insufficient_evidence'
FROM private.network_web_research_seeds WHERE research_id='quota-prior-1';
INSERT INTO private.network_web_research_seeds(country_code,canonical_domain,display_name,proposed_role,source_url,research_id)
SELECT 'RO','quota-new-'||g||'.test','New quota fixture '||g,
 'processor_service_provider','https://quota-new-'||g||'.test/','quota-new-'||g
FROM generate_series(1,52) g;
SET ROLE service_role;
DO $$
DECLARE r jsonb;
BEGIN
 BEGIN
   PERFORM public.net_ro_auto1_cycle('claim','{"limit":51}');
   RAISE EXCEPTION 'oversized batch accepted';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM<>'Invalid batch limit' THEN RAISE; END IF;
 END;
 r:=public.net_ro_auto1_cycle('claim','{"limit":50}');
 IF jsonb_array_length(r->'items')<>50 OR r->>'published'<>'0'
 THEN RAISE EXCEPTION 'quota first batch failed: %',r; END IF;
 r:=public.net_ro_auto1_cycle('claim','{"limit":50}');
 IF jsonb_array_length(r->'items')<>1 OR r->>'published'<>'0'
 THEN RAISE EXCEPTION 'quota remainder failed: %',r; END IF;
 r:=public.net_ro_auto1_cycle('claim','{"limit":50}');
 IF jsonb_array_length(r->'items')<>0 OR r->>'published'<>'0'
 THEN RAISE EXCEPTION '5000/day claim cap failed: %',r; END IF;
 IF (SELECT count(*) FROM private.net_ro_auto1_crawl_log
     WHERE claimed_at>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')<>5000
 OR (SELECT count(*) FROM private.net_ro_auto1_attempts a
     JOIN private.network_web_research_seeds s ON s.id=a.seed_id
     WHERE s.research_id LIKE 'quota-new-%' AND a.status='leased')<>51
 OR public.net_ro_auto1_cycle('release','{}')->>'status'<>'publication_disabled'
 THEN RAISE EXCEPTION 'crawl quota readback or evidence-only gate failed'; END IF;
END $$;
RESET ROLE;

-- Refill acceptance: real existing stage and private durable checkpoint.
DO $$
BEGIN
 IF has_function_privilege('anon','public.net_ro_auto1_refill(text,text,integer,integer,jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','public.net_ro_auto1_refill(text,text,integer,integer,jsonb)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.net_ro_auto1_refill(text,text,integer,integer,jsonb)','EXECUTE')
    OR has_table_privilege('service_role','private.net_ro_auto1_policy','UPDATE')
 THEN RAISE EXCEPTION 'refill ACL failed'; END IF;
END $$;
SET ROLE service_role;
SET request.jwt.claim.role='service_role';
DO $$
BEGIN
 IF public.net_ro_auto1_refill('plan','2026-11-18.0')->>'status'<>'disabled'
 THEN RAISE EXCEPTION 'refill must be disabled until owner activation'; END IF;
END $$;
RESET ROLE;
UPDATE private.net_ro_auto1_policy SET refill_enabled=true;
SET ROLE service_role;
DO $$
DECLARE r jsonb; item jsonb; r2 jsonb;
BEGIN
 r:=public.net_ro_auto1_refill('plan','2026-11-18.0');
 IF r->>'status'<>'ready' OR r->>'page'<>'0' THEN RAISE EXCEPTION 'first refill plan failed: %',r; END IF;
 item:=jsonb_build_object('domain','refill-test.ro','website','https://refill-test.ro/',
   'gers_id','00000000-0000-4000-8000-000000000101','label','REFILL TEST SRL',
   'category','metal_fabricator','source_taxonomy','steel_fabricator','source_dataset','meta',
   'license','CDLA-Permissive-2.0','country','RO','longitude',25,'latitude',46,'confidence',0.95);
 BEGIN
   PERFORM public.net_ro_auto1_refill('stage','2026-11-18.0',0,1,jsonb_build_array(item||'{"source_dataset":"foursquare"}'));
   RAISE EXCEPTION 'unapproved source accepted';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM<>'Invalid refill provenance or duplicate items' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.net_ro_auto1_feed_pages) THEN RAISE EXCEPTION 'failed page advanced cursor'; END IF;
 r:=public.net_ro_auto1_refill('stage','2026-11-18.0',0,1,jsonb_build_array(item));
 IF r->>'status'<>'staged' OR r->>'new_private_seeds'<>'1' OR r->>'published'<>'0'
 THEN RAISE EXCEPTION 'refill failed: %',r; END IF;
 IF NOT EXISTS(SELECT 1 FROM private.net_ro_auto1_feed_provenance
    WHERE canonical_domain='refill-test.ro' AND source_taxonomy='steel_fabricator')
    OR NOT EXISTS(SELECT 1 FROM private.network_web_research_seeds
       WHERE canonical_domain='refill-test.ro' AND source_kind='overture_places' AND publication_status='not_published')
 THEN RAISE EXCEPTION 'private provenance/seed readback failed'; END IF;
 IF public.net_ro_auto1_refill('stage','2026-11-18.0',0,1,jsonb_build_array(item))->>'status'<>'stale_page'
 THEN RAISE EXCEPTION 'page replay not rejected'; END IF;
 r:=public.net_ro_auto1_refill('plan','2026-11-18.0');
 IF r->>'page'<>'1' THEN RAISE EXCEPTION 'durable next window failed'; END IF;
 r:=public.net_ro_auto1_refill('stage','2026-11-18.0',1,1,jsonb_build_array(item));
 IF r->>'new_private_seeds'<>'0' OR r->>'published'<>'0' THEN RAISE EXCEPTION 'repeat seed not idempotent'; END IF;
 r:=public.net_ro_auto1_refill('stage','2026-11-18.0',2,0,'[]');
 IF r->>'status'<>'staged' OR public.net_ro_auto1_refill('plan','2026-11-18.0')->>'status'<>'release_exhausted'
 THEN RAISE EXCEPTION 'release exhaustion failed'; END IF;
 IF public.net_ro_auto1_refill('plan','2026-11-18.1')->>'page'<>'0'
 THEN RAISE EXCEPTION 'new release did not reset page'; END IF;
 IF EXISTS(SELECT 1 FROM public.network_companies WHERE website_domain='refill-test.ro')
 THEN RAISE EXCEPTION 'discovery published a company'; END IF;
END $$;
RESET ROLE;
INSERT INTO private.network_web_research_seeds(country_code,canonical_domain,display_name,proposed_role,source_url,research_id)
SELECT 'RO','refill-backlog-'||g||'.test','Backlog '||g,'processor_service_provider',
 'https://refill-backlog-'||g||'.test/','refill-backlog-'||g FROM generate_series(1,500) g;
SET ROLE service_role;
DO $$
BEGIN
 IF public.net_ro_auto1_refill('plan','2026-11-18.1')->>'status'<>'queue_sufficient'
 THEN RAISE EXCEPTION 'refill low water failed'; END IF;
END $$;
RESET ROLE;
SELECT 'NET-RO-AUTO1 SQL acceptance passed' AS result;
