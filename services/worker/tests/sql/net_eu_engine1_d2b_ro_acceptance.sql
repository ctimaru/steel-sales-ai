-- Real PostgreSQL native RO contract. Synthetic test credentials/roles
-- only in the disposable fixture, never in the maintenance migration.
CREATE FUNCTION private.eu_ro_test_fail_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.domain='ro-transfer-rollback.ro' THEN RAISE EXCEPTION 'synthetic RO receipt failure'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER eu_ro_test_fail_receipt BEFORE INSERT ON private.net_eu_engine1_ro_handoffs
 FOR EACH ROW EXECUTE FUNCTION private.eu_ro_test_fail_receipt();

DO $test$
DECLARE p jsonb; b jsonb; c jsonb; f jsonb; r jsonb; result jsonb;
 ta uuid; tb uuid; tc uuid; tf uuid; seed_a uuid; seed_b uuid; seed_c uuid;
 rel text:='2026-12-01.0'; role_name text;
BEGIN
 FOR role_name IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
   IF has_table_privilege(role_name,'private.net_eu_engine1_ro_handoffs','SELECT,INSERT,UPDATE')
     OR has_table_privilege(role_name,'private.net_eu_engine1_catalog_v','SELECT')
     OR has_table_privilege(role_name,'private.net_eu_engine1_ro_handoff_policy','UPDATE')
     OR has_function_privilege(role_name,'private.net_eu_engine1_handoff_ro(uuid)','EXECUTE')
     OR has_function_privilege(role_name,'private.net_eu_engine1_ro_stage_core(text,jsonb)','EXECUTE')
   THEN RAISE EXCEPTION 'RO: ACL regression %',role_name; END IF;
 END LOOP;
 IF has_table_privilege('anon','private.net_eu_engine1_ro_guard_v','SELECT')
  OR has_table_privilege('authenticated','private.net_eu_engine1_ro_guard_v','SELECT')
  OR NOT has_table_privilege('service_role','private.net_eu_engine1_ro_guard_v','SELECT')
  OR has_table_privilege('service_role','private.net_eu_engine1_ro_guard_v','INSERT,UPDATE,DELETE')
  OR has_table_privilege('service_role','private.net_pipeline1b2l_source_rights','SELECT')
  OR NOT has_function_privilege('service_role','public.net_ro_overture1_stage(text,jsonb)','EXECUTE')
  OR has_function_privilege('anon','public.net_ro_overture1_stage(text,jsonb)','EXECUTE')
  THEN RAISE EXCEPTION 'RO: projection or wrapper ACL mismatch'; END IF;
 IF (SELECT count(*) FROM pg_class WHERE oid IN ('private.net_eu_engine1_ro_handoff_policy'::regclass,
  'private.net_eu_engine1_ro_handoffs'::regclass) AND relrowsecurity)<>2 THEN RAISE EXCEPTION 'RO: RLS missing'; END IF;
 UPDATE private.net_eu_engine1_policy SET intake_enabled=true,expires_at=clock_timestamp()+interval '1 hour',daily_candidate_cap=500;
 UPDATE private.net_eu_engine1_route_policy SET enabled=true,expires_at=clock_timestamp()+interval '1 hour',daily_cap=50;
 UPDATE private.net_eu_engine1_route_markets SET enabled=true,daily_cap=20,max_inflight=10 WHERE country='RO';
 p:=pg_temp.eu_pointer('ro-transfer-a.ro',801,'RO',0,rel);
 b:=pg_temp.eu_pointer('ro-transfer-b.ro',802,'RO',0,rel);
 c:=pg_temp.eu_pointer('ro-transfer-c.ro',803,'RO',0,rel);
 f:=pg_temp.eu_pointer('ro-transfer-rollback.ro',804,'RO',0,rel);
 r:=pg_temp.eu_report(jsonb_build_array(p,b,c,f),'RO',0,rel);
 PERFORM private.net_eu_engine1_stage_adapter_window(pg_temp.eu_bundle(r,jsonb_build_array(
  pg_temp.eu_prepared(p,pg_temp.eu_native(p)),pg_temp.eu_prepared(b,pg_temp.eu_native(b)),
  pg_temp.eu_prepared(c,pg_temp.eu_native(c)),pg_temp.eu_prepared(f,pg_temp.eu_native(f)))),true);
 result:=private.net_eu_engine1_route_claim('RO',10);
 IF jsonb_array_length(result->'leases')<>4 THEN RAISE EXCEPTION 'RO: claim failed %',result; END IF;
 SELECT (v->>'token')::uuid INTO STRICT ta FROM jsonb_array_elements(result->'leases') v WHERE v->>'domain'='ro-transfer-a.ro';
 SELECT (v->>'token')::uuid INTO STRICT tb FROM jsonb_array_elements(result->'leases') v WHERE v->>'domain'='ro-transfer-b.ro';
 SELECT (v->>'token')::uuid INTO STRICT tc FROM jsonb_array_elements(result->'leases') v WHERE v->>'domain'='ro-transfer-c.ro';
 SELECT (v->>'token')::uuid INTO STRICT tf FROM jsonb_array_elements(result->'leases') v WHERE v->>'domain'='ro-transfer-rollback.ro';
 BEGIN
  PERFORM private.net_eu_engine1_handoff_ro(ta);
  RAISE EXCEPTION 'disabled handoff accepted';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM='disabled handoff accepted' OR SQLERRM NOT LIKE '%disabled or expired%' THEN RAISE; END IF;
 END;
 UPDATE private.net_eu_engine1_ro_handoff_policy SET enabled=true,expires_at=clock_timestamp()+interval '1 hour',daily_cap=1,backlog_cap=1;
 BEGIN
  PERFORM private.net_eu_engine1_handoff_ro(ta);
  RAISE EXCEPTION 'native disabled accepted';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM='native disabled accepted' OR SQLERRM NOT LIKE '%disabled or expired%' THEN RAISE; END IF;
 END;
 UPDATE private.net_ro_auto1_policy SET enabled=true,refill_enabled=true,valid_until=clock_timestamp()+interval '1 hour',
  daily_crawl_cap=50,daily_publish_cap=25,minimal_facts_attested=true,
  attestation_note='Synthetic fixture narrow factual attestation only';
 result:=private.net_eu_engine1_handoff_ro(ta);
 IF result->>'status'<>'handed_off' OR result->>'national_writes'<>'1' OR result->>'published'<>'0' THEN
  RAISE EXCEPTION 'RO: handoff failed %',result; END IF;
 SELECT seed_id INTO STRICT seed_a FROM private.net_eu_engine1_ro_handoffs WHERE token=ta;
 IF NOT EXISTS(SELECT 1 FROM private.net_ro_overture_leads WHERE canonical_domain='ro-transfer-a.ro'
   AND gers_id=(p->>'gers_id')::uuid AND observed_lon=26.1 AND observed_lat=46.1)
  OR NOT EXISTS(SELECT 1 FROM private.network_web_research_seeds WHERE id=seed_a AND source_kind='overture_places'
    AND publication_status='not_published')
  OR NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_route_jobs WHERE domain='ro-transfer-a.ro' AND state='handed_off' AND token IS NULL)
  OR NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_route_attempts WHERE token=ta AND outcome='handed_off')
  THEN RAISE EXCEPTION 'RO: native lead/seed/settlement mismatch'; END IF;
 IF private.net_eu_engine1_handoff_ro(ta)->>'status'<>'already_handed_off' THEN RAISE EXCEPTION 'RO: replay failed'; END IF;
 IF private.net_eu_engine1_handoff_ro(tb)->>'status'<>'handoff_daily_cap' THEN RAISE EXCEPTION 'RO: handoff daily cap bypass'; END IF;
 UPDATE private.net_eu_engine1_ro_handoff_policy SET daily_cap=20;
 IF private.net_eu_engine1_handoff_ro(tb)->>'status'<>'handoff_backlog_cap' THEN RAISE EXCEPTION 'RO: backlog cap bypass'; END IF;
 UPDATE private.net_eu_engine1_ro_handoff_policy SET backlog_cap=20;
 -- Simulate already-accounted native intake. 4999 national + 1 EU = 5000.
 INSERT INTO private.net_ro_auto1_feed_pages(dataset_release,scan_page,observed,received,new_leads,new_seeds)
 SELECT rel,g,n,n,0,0 FROM (VALUES(0,1280),(1,1280),(2,1280),(3,1159)) x(g,n);
 IF private.net_eu_engine1_handoff_ro(tb)->>'status'<>'handoff_daily_cap' THEN RAISE EXCEPTION 'RO: shared national cap bypass'; END IF;
END;
$test$;

SET ROLE service_role;
DO $quota$
DECLARE r jsonb;
BEGIN
 r:=public.net_ro_auto1_refill('plan','2026-12-01.0');
 IF r->>'status'<>'daily_intake_cap' THEN RAISE EXCEPTION 'RO: refill did not count EU receipts %',r; END IF;
END;
$quota$;
RESET ROLE;

DELETE FROM private.net_ro_auto1_feed_pages WHERE dataset_release='2026-12-01.0';
DO $continue$
DECLARE p jsonb; b jsonb; r jsonb; result jsonb; tb uuid; tc uuid; tf uuid;
 rel text:='2026-12-01.0';
BEGIN
 SELECT token INTO STRICT tb FROM private.net_eu_engine1_route_jobs WHERE domain='ro-transfer-b.ro';
 SELECT token INTO STRICT tc FROM private.net_eu_engine1_route_jobs WHERE domain='ro-transfer-c.ro';
 SELECT token INTO STRICT tf FROM private.net_eu_engine1_route_jobs WHERE domain='ro-transfer-rollback.ro';
 BEGIN
  PERFORM private.net_eu_engine1_handoff_ro(tf);
  RAISE EXCEPTION 'synthetic failure ignored';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM IS DISTINCT FROM 'synthetic RO receipt failure' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM private.net_ro_overture_leads WHERE canonical_domain='ro-transfer-rollback.ro')
 OR EXISTS(SELECT 1 FROM private.network_web_research_seeds WHERE canonical_domain='ro-transfer-rollback.ro')
 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_ro_handoffs WHERE token=tf)
 OR NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_route_jobs WHERE token=tf AND state='leased')
 OR NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_route_attempts WHERE token=tf AND outcome='claimed')
 THEN RAISE EXCEPTION 'RO: native lead/seed rollback failed'; END IF;
 IF private.net_eu_engine1_handoff_ro(tb)->>'status'<>'handed_off'
 OR private.net_eu_engine1_handoff_ro(tc)->>'status'<>'handed_off' THEN RAISE EXCEPTION 'RO: later handoff failed'; END IF;
 -- No cursor advancement by EU handoff.
 IF EXISTS(SELECT 1 FROM private.net_ro_auto1_feed_pages) THEN RAISE EXCEPTION 'RO: EU consumed native cursor'; END IF;
 p:=pg_temp.eu_pointer('ro-transfer-a.ro',801,'RO',1,rel);
 r:=pg_temp.eu_report(jsonb_build_array(p),'RO',1,rel);
 PERFORM private.net_eu_engine1_stage_adapter_window(pg_temp.eu_bundle(r,jsonb_build_array(pg_temp.eu_prepared(p,pg_temp.eu_native(p)))),true);
 IF EXISTS(SELECT 1 FROM private.net_eu_engine1_ro_guard_v g JOIN private.net_eu_engine1_ro_handoffs h USING(seed_id)
    WHERE h.domain='ro-transfer-a.ro' AND g.blocked) THEN RAISE EXCEPTION 'RO: exact repeat held its own seed'; END IF;
 b:=pg_temp.eu_pointer('ro-transfer-b.ro',802,'RO',2,rel);
 r:=pg_temp.eu_report('[]'::jsonb,'RO',2,rel,jsonb_build_array(b,pg_temp.eu_pointer('ro-transfer-b.ro',805,'RO',2,rel)));
 PERFORM private.net_eu_engine1_stage_adapter_window(pg_temp.eu_bundle(r,'[]'::jsonb),true);
 IF NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_ro_guard_v g JOIN private.net_eu_engine1_ro_handoffs h USING(seed_id)
    WHERE h.domain='ro-transfer-b.ro' AND g.blocked) THEN RAISE EXCEPTION 'RO: contradiction did not block native claim'; END IF;
END;
$continue$;

-- Legacy service entry point still requires its original auth.role.
SET ROLE service_role;
DO $legacy$
DECLARE r jsonb; payload jsonb;
BEGIN
 payload:=jsonb_build_object('gers_id','00000000-0000-4000-8000-000000000806',
  'domain','ro-transfer-legacy.ro','website','https://ro-transfer-legacy.ro/',
  'label','Synthetic legacy company','category','metal_fabricator',
  'source_dataset','meta','license','CDLA-Permissive-2.0','country','RO',
  'longitude',26.1,'latitude',46.1,'confidence',0.95);
 BEGIN
  PERFORM public.net_ro_overture1_stage('2026-12-01.0',jsonb_build_array(payload));
  RAISE EXCEPTION 'missing JWT accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.role','service_role',true);
 r:=public.net_ro_overture1_stage('2026-12-01.0',jsonb_build_array(payload));
 IF r->>'new_private_seeds'<>'1' THEN RAISE EXCEPTION 'RO: legacy stage regression %',r; END IF;
 r:=public.net_ro_auto1_refill('plan','2026-12-01.0');
 IF r->>'daily_remaining'<>'4997' OR r->>'page'<>'0' THEN RAISE EXCEPTION 'RO: shared receipt accounting %',r; END IF;
 r:=public.net_ro_auto1_cycle('claim','{"limit":50}'::jsonb);
 IF jsonb_array_length(r->'items')<>3 OR EXISTS(SELECT 1 FROM jsonb_array_elements(r->'items') x WHERE x->>'domain'='ro-transfer-b.ro')
 THEN RAISE EXCEPTION 'RO: native claim conflict or legacy regression %',r; END IF;
END;
$legacy$;
RESET ROLE;

-- Fresh, private restriction recorded after the native lease; the existing
-- service role has no raw rights table access, but its derived guard sees it.
INSERT INTO private.net_pipeline1b2l_source_rights VALUES('ro-transfer-c.ro');
SET ROLE service_role;
DO $record$
DECLARE item record; r jsonb; payload jsonb; pub jsonb;
BEGIN
 FOR item IN SELECT s.id,s.canonical_domain,a.lease_token
 FROM private.network_web_research_seeds s JOIN private.net_ro_auto1_attempts a ON a.seed_id=s.id
 WHERE a.status='leased'
 LOOP
   payload:=jsonb_build_object('seed_id',item.id,'lease_token',item.lease_token,
    'outcome','supported','legal_name','SYNTHETIC '||replace(item.canonical_domain,'.ro','')||' SRL',
    'role','processor_service_provider','source_url','https://'||item.canonical_domain||'/about',
    'terms_checked',true,'restriction_detected',false,'terms_source_url','https://'||item.canonical_domain||'/terms');
   r:=public.net_ro_auto1_cycle('record',payload);
   IF r->>'status'<>'recorded' THEN RAISE EXCEPTION 'RO: record failed %',r; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM private.net_ro_auto1_attempts a JOIN private.network_web_research_seeds s ON s.id=a.seed_id
   WHERE s.canonical_domain='ro-transfer-c.ro' AND a.status='held')
 OR EXISTS(SELECT 1 FROM private.net_ro1_domain_verification_evidence WHERE canonical_domain='ro-transfer-c.ro')
 OR NOT EXISTS(SELECT 1 FROM private.net_ro1_domain_verification_evidence WHERE canonical_domain='ro-transfer-a.ro'
   AND rights_checked AND permissions_checked AND NOT published) THEN RAISE EXCEPTION 'RO: native record guard mismatch'; END IF;
 pub:=private.net_ro1_auto2_publish_verified(25,false);
 IF (pub->>'eligible')::int<>1 OR (pub->>'previewed')::int<>1 THEN RAISE EXCEPTION 'RO: EU origin leaked to publisher preview %',pub; END IF;
 pub:=private.net_ro1_auto2_publish_verified(25,true);
 IF (pub->>'created_now')::int<>1 OR NOT EXISTS(SELECT 1 FROM public.network_companies WHERE website_domain='ro-transfer-legacy.ro')
 OR EXISTS(SELECT 1 FROM public.network_companies WHERE website_domain IN ('ro-transfer-a.ro','ro-transfer-b.ro','ro-transfer-c.ro'))
 THEN RAISE EXCEPTION 'RO: publisher fence or legacy regression %',pub; END IF;
 BEGIN
   INSERT INTO private.network_ro14c_publication_links(research_id,seed_id,company_id,published_source_url,publication_wave)
   SELECT research_id,id,gen_random_uuid(),source_url,'synthetic-forbidden'
     FROM private.network_web_research_seeds WHERE canonical_domain='ro-transfer-a.ro';
   RAISE EXCEPTION 'publication-link fence bypass';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM IS DISTINCT FROM 'EU RO publication not authorized' THEN RAISE; END IF;
 END;
END;
$record$;
RESET ROLE;
DO $final$
BEGIN
 IF (SELECT count(*) FROM private.net_eu_engine1_ro_handoffs)<>3
 OR (SELECT count(*) FROM private.net_ro_overture_leads)<>4
 OR (SELECT count(*) FROM private.network_web_research_seeds)<>4
 OR (SELECT count(*) FROM public.network_companies)<>1
 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_ro_guard_v g JOIN private.network_ro14c_publication_links l USING(seed_id))
 THEN RAISE EXCEPTION 'RO: unexpected final native/canonical state'; END IF;
 RAISE NOTICE 'EU_D2B_RO_PASS: real lead+seed, exact settlement and rollback, shared quota, fresh catalog holds, native service ACL, legacy crawl/publisher regression and EU publication fence';
END;
$final$;
DROP TRIGGER eu_ro_test_fail_receipt ON private.net_eu_engine1_ro_handoffs;
DROP FUNCTION private.eu_ro_test_fail_receipt();
