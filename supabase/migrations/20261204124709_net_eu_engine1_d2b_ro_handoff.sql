-- D2.B.2: real private RO handoff; automatic publication of EU-origin RO
-- seeds is deliberately fenced until separate acceptance of the release path.
-- Preserve original native stage auth and all native source validators.
-- No scheduler, activation, JWT/role simulation, or broad catalog grants.

-- The live native stage/publisher definitions were compared with the
-- existing repository migrations; fail closed if either has since drifted.
DO $preflight$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.net_ro_overture1_stage(text,jsonb)')
   AND prosecdef AND pg_get_userbyid(proowner)='postgres' AND md5(prosrc)='174cc16181e6eb28a55abd697ec0c2da')
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('private.net_ro1_auto2_publish_verified(integer,boolean)')
   AND NOT prosecdef AND pg_get_userbyid(proowner)='postgres' AND md5(prosrc)='2d3327905001f126f68d2c14265cc35e') THEN
   RAISE EXCEPTION 'RO native definition drift; reconcile before migration';
 END IF;
END;
$preflight$;

CREATE TABLE private.net_eu_engine1_ro_handoff_policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 expires_at timestamptz NOT NULL DEFAULT now(),
 daily_cap integer NOT NULL DEFAULT 6 CHECK(daily_cap BETWEEN 1 AND 5000),
 backlog_cap integer NOT NULL DEFAULT 250 CHECK(backlog_cap BETWEEN 1 AND 500)
);
INSERT INTO private.net_eu_engine1_ro_handoff_policy(singleton) VALUES(true);
CREATE TABLE private.net_eu_engine1_ro_handoffs (
 token uuid PRIMARY KEY REFERENCES private.net_eu_engine1_route_attempts(token),
 country text NOT NULL DEFAULT 'RO' CHECK(country='RO'),
 domain text NOT NULL UNIQUE,
 gers_id uuid NOT NULL UNIQUE,
 source_release text NOT NULL,
 seed_id uuid NOT NULL UNIQUE REFERENCES private.network_web_research_seeds(id),
 handed_off_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(source_release,domain) REFERENCES private.net_ro_overture_leads(dataset_release,canonical_domain),
 FOREIGN KEY(country,domain,gers_id) REFERENCES private.net_eu_engine1_adapter_evidence(country,domain,gers_id)
);
CREATE INDEX net_eu_engine1_ro_handoffs_at_idx ON private.net_eu_engine1_ro_handoffs(handed_off_at);
ALTER TABLE private.net_eu_engine1_ro_handoff_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_ro_handoffs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_eu_engine1_ro_handoff_policy,private.net_eu_engine1_ro_handoffs
 FROM PUBLIC,anon,authenticated,service_role;

-- One catalog definition, extracted byte-for-byte from the existing DE
-- reconciler. This view is private and not granted to service_role.
CREATE VIEW private.net_eu_engine1_catalog_v WITH (security_barrier=true) AS
    SELECT s.domain AS raw_domain, 'suppressed'::text AS kind, 'suppression'::text AS origin, 0 AS priority
      FROM public.network_netfast3_suppressed_domains s
    UNION ALL SELECT d.domain,'held_rights','source_rights',1 FROM private.net_pipeline1b2l_source_rights d
    -- All rights records are held for reconciliation; no automatic permission.
    UNION ALL SELECT d.domain,'held_rights','revoked_permission',1 FROM public.network_netcov2b_domain_permissions d WHERE d.revoked_at IS NOT NULL
    UNION ALL SELECT c.website_domain,
      CASE WHEN c.country_code='DE' THEN 'canonical_de' ELSE 'cross_country_identity_hold' END,
      'canonical',2 FROM public.network_companies c
    UNION ALL SELECT s.canonical_domain,
      CASE WHEN s.country_code='DE' THEN 'existing_private_seed' ELSE 'cross_country_identity_hold' END,
      'research_seeds',3 FROM private.network_web_research_seeds s
    UNION ALL SELECT d.canonical_domain,'existing_discovery','discovery_candidates',4 FROM public.network_company_discovery_candidates d
    UNION ALL SELECT d.domain,'existing_discovery','domain_leads',4 FROM public.network_discovery_domain_leads d
    UNION ALL SELECT d.website_domain,'existing_discovery','bulk_intake',4 FROM public.network_bulk_intake_rows d
    UNION ALL SELECT d.canonical_domain,'existing_discovery','core_targets',4 FROM public.network_core_target_leads d
    UNION ALL SELECT d.domain,'existing_discovery','it_seed1',4 FROM private.net_it_seed1_domains d
    UNION ALL SELECT d.canonical_domain,'existing_discovery','ro_overture',4 FROM private.net_ro_overture_leads d
    UNION ALL SELECT d.canonical_domain,'existing_discovery','private_bulk_intake',4 FROM private.net_pipeline1b2k_bulk_intake_queue d
    UNION ALL SELECT d.canonical_domain,'existing_discovery','private_bulk_qualification',4 FROM private.net_pipeline1b2l_bulk_qualification d
    UNION ALL SELECT d.domain,'existing_discovery','netfast2',4 FROM public.network_netfast2_structured_entities d
    UNION ALL SELECT d.domain,'existing_discovery','netfast3',4 FROM public.network_netfast3_entities d
    UNION ALL SELECT d.domain,'existing_discovery','netfast_visible',4 FROM private.netfast_public_visible_records d
    UNION ALL SELECT d.domain,'existing_discovery','netfast_discovered',4 FROM private.netfast_discovered_records d
    UNION ALL SELECT d.domain,'existing_discovery','eu_trader_research',4 FROM private.netdata1eu_trader_research d
    UNION ALL SELECT d.website_domain,'existing_discovery','cordis_research',4 FROM public.network_netfast3b_cordis_research d
    UNION ALL SELECT d.domain,'existing_discovery','it_overture',4 FROM private.net_it_overture_provenance d
    UNION ALL SELECT d.canonical_domain,'already_in_de_queue','de_overture',5 FROM private.net_de_overture_leads d;
REVOKE ALL ON private.net_eu_engine1_catalog_v FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.net_de_overture1_reconcile(p_domains text[])
RETURNS TABLE(domain text, disposition text, source text)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO ''
AS $fn$
BEGIN
  IF p_domains IS NULL OR cardinality(p_domains) NOT BETWEEN 1 AND 250
      OR EXISTS (SELECT 1 FROM unnest(p_domains) d
        WHERE d IS NULL OR length(d)>253
          OR d !~ '^[a-z0-9][a-z0-9.-]*[.][a-z]{2,24}$'
          OR d LIKE '%..%' OR d LIKE 'www.%') THEN
    RAISE EXCEPTION 'DE discovery: invalid domain batch';
  END IF;
  RETURN QUERY
  WITH input AS (SELECT DISTINCT d FROM unnest(p_domains) AS a(d)),
  catalog AS MATERIALIZED (
    SELECT * FROM private.net_eu_engine1_catalog_v
  ), normalized AS MATERIALIZED (
    SELECT DISTINCT regexp_replace(rtrim(lower(btrim(raw_domain)),'.'),'^www[.]','') AS host,
           kind, origin, priority FROM catalog WHERE raw_domain IS NOT NULL
  )
  SELECT i.d AS domain,
    COALESCE(CASE WHEN m.host<>i.d AND m.kind NOT IN ('suppressed','held_rights')
                  THEN 'related_domain_hold' ELSE m.kind END,
      CASE WHEN i.d ~ '(^|[.])(weblocator[.]de|regional[.]de|jimdo[.]com|jimdoweb[.]com|kpage[.]de|comodul[.]de)$'
        THEN 'hosted_or_directory_hold'
           WHEN EXISTS (SELECT 1 FROM input other WHERE other.d<>i.d
             AND (right(other.d,length(i.d)+1)='.'||i.d
               OR right(i.d,length(other.d)+1)='.'||other.d))
             THEN 'related_domain_hold'
           ELSE 'net_new_domain' END) AS disposition,
    COALESCE(m.origin,'none') AS source
  FROM input i
  LEFT JOIN LATERAL (
    SELECT n.* FROM normalized n
    WHERE n.host=i.d
       OR right(i.d,length(n.host)+1)='.'||n.host
       OR right(n.host,length(i.d)+1)='.'||i.d
    ORDER BY n.priority, (n.host=i.d) DESC,n.origin,n.host LIMIT 1
  ) m ON true
  ORDER BY i.d;
END;
$fn$;


-- Minimal privileged read projection for the EXISTING service-role worker:
-- only seed id, delivery time and deny/allow boolean. No receipt tokens,
-- raw catalog records, queue manifests or source rights are exposed.
-- Owner-view permission is intentional to compute a fresh hold without
-- granting the worker any of the underlying private catalog tables.
CREATE VIEW private.net_eu_engine1_ro_guard_v WITH (security_barrier=true) AS
SELECT h.seed_id,h.handed_off_at,
  (NOT EXISTS(
    SELECT 1 FROM private.net_eu_engine1_queue q
      JOIN private.net_eu_engine1_adapter_evidence e USING(country,domain,gers_id)
      JOIN private.net_ro_overture_leads l ON l.dataset_release=h.source_release
        AND l.canonical_domain=h.domain AND l.gers_id=h.gers_id
      JOIN private.network_web_research_seeds s ON s.id=h.seed_id
        AND s.country_code='RO' AND s.canonical_domain=h.domain
        AND s.research_id='NET-RO-OVERTURE-'||replace(h.gers_id::text,'-','')
    WHERE (q.country,q.domain,q.gers_id)=(h.country,h.domain,h.gers_id)
      AND q.state='awaiting_adapter' AND e.state='prepared'
      AND (e.source_release,e.source_page)=(q.first_release,q.first_page)
      AND e.source_release=h.source_release
  ) OR EXISTS (
    SELECT 1 FROM private.net_eu_engine1_catalog_v v
    CROSS JOIN LATERAL (SELECT regexp_replace(rtrim(lower(btrim(v.raw_domain)),'.'),'^www[.]','') host) n
    WHERE (n.host=h.domain OR right(n.host,length(h.domain)+1)='.'||h.domain
      OR right(h.domain,length(n.host)+1)='.'||n.host)
      AND NOT (n.host=h.domain AND v.origin IN ('research_seeds','ro_overture'))
  ) OR EXISTS(
    SELECT 1 FROM private.network_web_research_seeds s
      WHERE s.id<>h.seed_id AND regexp_replace(rtrim(lower(btrim(s.canonical_domain)),'.'),'^www[.]','')=h.domain
  ) OR EXISTS(
    SELECT 1 FROM private.net_ro_overture_leads l
      WHERE (l.gers_id=h.gers_id OR regexp_replace(rtrim(lower(btrim(l.canonical_domain)),'.'),'^www[.]','')=h.domain)
        AND (l.dataset_release,l.canonical_domain,l.gers_id)<>(h.source_release,h.domain,h.gers_id)
  ) OR EXISTS(SELECT 1 FROM private.net_it_overture_provenance WHERE overture_gers_id::text=h.gers_id::text)
    OR EXISTS(SELECT 1 FROM private.net_de_overture_leads WHERE gers_id=h.gers_id)
  ) AS blocked
FROM private.net_eu_engine1_ro_handoffs h;
REVOKE ALL ON private.net_eu_engine1_ro_guard_v FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON private.net_eu_engine1_ro_guard_v TO service_role;

-- Reuse the native validation/insert body. The private core remains
-- maintenance-only; the existing public service-only wrapper retains its
-- original privilege and JWT gate, no new definer entry point.
CREATE FUNCTION private.net_eu_engine1_ro_stage_core(p_release text, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO ''
AS $function$
DECLARE
  v_received integer;
  v_valid integer;
  v_staged integer;
  v_seeded integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('NET-RO-AUTO1-CYCLE'));
  IF p_release IS NULL OR
     p_release !~ '^20[0-9]{2}-(0[1-9]|1[0-2])-[0-3][0-9][.][0-9]+$'
     OR p_release<'2026-11-18.0' THEN
    RAISE EXCEPTION 'RO Overture stage: invalid release';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items)<>'array' THEN
    RAISE EXCEPTION 'RO Overture stage: expected array';
  END IF;
  v_received:=jsonb_array_length(p_items);
  IF v_received<1 OR v_received>200 THEN
    RAISE EXCEPTION 'RO Overture stage: 1..200 records only';
  END IF;

  WITH rows AS (
    SELECT * FROM jsonb_to_recordset(p_items) AS x(
      gers_id text,domain text,website text,label text,
      category text,source_dataset text,license text,country text,
      longitude numeric,latitude numeric,confidence numeric
    )
  )
  SELECT count(*) INTO v_valid FROM rows x
  WHERE x.gers_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND x.domain ~ '^[a-z0-9][a-z0-9.-]*[.][a-z]{2,24}$'
    AND x.domain NOT LIKE '%..%'
    AND x.domain NOT IN ('facebook.com','instagram.com','linkedin.com',
      'google.com','maps.google.com','youtube.com','tiktok.com','wixsite.com')
    AND x.website LIKE 'https://%'
    AND lower(regexp_replace(
      split_part(split_part(x.website,'://',2),'/',1),
      '^www[.]','','i'))=x.domain
    AND x.label IS NOT NULL AND char_length(btrim(x.label)) BETWEEN 3 AND 180
    AND x.label !~ '[@<>]'
    AND (
      x.category IN ('metal_fabricator','sheet_metal_fabricator',
        'metal_supplier','steel_mill','steel_supplier','machine_shop',
        'welding_service','metal_processing','metalworking')
      OR (x.category='keyword_industrial_hint'
        AND x.label ~* '(metal|metall|steel|sider|profil|carpenter|sudur|forjat|prelucr|(^|[^a-z])(inox|tub|teav|țeav|fier|oțel))'
        AND x.label !~* '(hotel|motel|resort|hostel|restaurant|pensiun|cafenea|cafe|bubble.?tea|salon|cosmetic|beauty|epil|gym|fitness|muze|museum|biseric|church|scoal|școal|school|laser.?tag|barber|spa|dent|stomat|clinic|dermat|chirurg|estet|fotbal|football|stadion|printer|imprimant|toner|cartu|detecto|laser.?game|lasertime|metalul.?buz)')
    )
    AND x.source_dataset ~ '^[a-zA-Z0-9_-]{2,60}$'
    AND x.license='CDLA-Permissive-2.0'
    AND x.country='RO'
    AND x.longitude BETWEEN 20.0 AND 30.3
    AND x.latitude BETWEEN 43.5 AND 48.4
    AND x.confidence BETWEEN 0.75 AND 1.0;
  IF v_valid<>v_received THEN
    RAISE EXCEPTION 'RO Overture stage: invalid source/country/domain/item';
  END IF;

  WITH rows AS MATERIALIZED (
    SELECT * FROM jsonb_to_recordset(p_items) AS x(
      gers_id text,domain text,website text,label text,
      category text,source_dataset text,license text,country text,
      longitude numeric,latitude numeric,confidence numeric
    )
  ), ins AS (
    INSERT INTO private.net_ro_overture_leads(
      dataset_release,canonical_domain,gers_id,place_label,place_category,
      source_dataset,source_license,source_audit_url,website_url,
      observed_lon,observed_lat,confidence,state
    )
    SELECT p_release,x.domain,x.gers_id::uuid,x.label,x.category,
      x.source_dataset,x.license,
      'https://docs.overturemaps.org/guides/places/',x.website,
      x.longitude,x.latitude,x.confidence,
      CASE
        WHEN EXISTS(SELECT 1 FROM public.network_netfast3_suppressed_domains d
          WHERE d.domain=x.domain) THEN 'suppressed'
        WHEN EXISTS(SELECT 1 FROM public.network_companies c
          WHERE c.country_code='RO' AND c.archived_at IS NULL
          AND c.website_domain=x.domain) THEN 'already_published'
        WHEN EXISTS(SELECT 1 FROM private.network_web_research_seeds s
          WHERE s.country_code='RO' AND s.canonical_domain=x.domain)
          THEN 'already_in_queue'
        ELSE 'needs_first_party'
      END
    FROM rows x
    ON CONFLICT DO NOTHING
    RETURNING canonical_domain
  )
  SELECT count(*) INTO v_staged FROM ins;

  -- The lead and seed writes must be separate SQL statements: in PG,
  -- a data-modifying CTE cannot see siblings' table writes in one snapshot.
  INSERT INTO private.network_web_research_seeds(
    country_code,canonical_domain,display_name,proposed_role,
    source_url,source_summary,source_kind,review_lane,research_id,batch_key
  )
  SELECT 'RO',l.canonical_domain,l.place_label,
    CASE WHEN l.place_category IN ('metal_supplier','steel_supplier')
      THEN 'trader_distributor'
      WHEN l.place_category='steel_mill' THEN 'producer'
      ELSE 'processor_service_provider' END,
    'https://'||l.canonical_domain||'/',
    'Overture Places discovery pointer only. Industrial activity, legal name, Romanian operation, website and rights require independent first-party verification.',
    'overture_places','overture_needs_firstparty_identity',
    'NET-RO-OVERTURE-'||replace(l.gers_id::text,'-',''),
    'NET-RO-OVERTURE-'||p_release
  FROM private.net_ro_overture_leads l
  JOIN (SELECT DISTINCT x.domain FROM jsonb_to_recordset(p_items)
        AS x(domain text)) source ON source.domain=l.canonical_domain
  WHERE l.dataset_release=p_release AND l.state='needs_first_party'
    AND NOT EXISTS (SELECT 1 FROM public.network_companies c
      WHERE c.country_code='RO' AND c.archived_at IS NULL
        AND c.website_domain=l.canonical_domain)
    AND NOT EXISTS (SELECT 1 FROM public.network_netfast3_suppressed_domains d
      WHERE d.domain=l.canonical_domain)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_seeded=ROW_COUNT;

  RETURN jsonb_build_object(
    'contract','net-ro-overture1-v1',
    'release',p_release,
    'received',v_received,
    'new_leads',v_staged,
    'new_private_seeds',v_seeded,
    'published',0,
    'requires_first_party_identity',true
  );
END;
$function$
;

REVOKE ALL ON FUNCTION private.net_eu_engine1_ro_stage_core(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.net_ro_overture1_stage(p_release text,p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN
   RAISE EXCEPTION 'RO Overture stage: service_role required' USING ERRCODE='42501';
 END IF;
 RETURN private.net_eu_engine1_ro_stage_core(p_release,p_items);
END;
$$;
REVOKE ALL ON FUNCTION public.net_ro_overture1_stage(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.net_ro_overture1_stage(text,jsonb) TO service_role;

CREATE FUNCTION private.net_eu_engine1_handoff_ro(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE
 v_now timestamptz;
 policy private.net_eu_engine1_ro_handoff_policy%ROWTYPE;
 native_policy private.net_ro_auto1_policy%ROWTYPE;
 receipt private.net_eu_engine1_ro_handoffs%ROWTYPE;
 job private.net_eu_engine1_route_jobs%ROWTYPE;
 prepared jsonb; payload jsonb; result jsonb; release_name text; native_seed uuid;
 used bigint; shared_used bigint; backlog bigint;
BEGIN
 IF p_token IS NULL THEN RAISE EXCEPTION 'RO handoff: token required'; END IF;
 PERFORM private.net_eu_engine1_route_lock();
 PERFORM pg_advisory_xact_lock(hashtext('NET-RO-AUTO1-CYCLE'));
 PERFORM pg_advisory_xact_lock(hashtext('NET-RO1-AUTO2-VERIFIED-PUBLISHER'));
 SELECT * INTO receipt FROM private.net_eu_engine1_ro_handoffs WHERE token=p_token;
 IF FOUND THEN RETURN jsonb_build_object('status','already_handed_off','country','RO','national_writes',0,'published',0); END IF;
 SELECT * INTO job FROM private.net_eu_engine1_route_jobs WHERE token=p_token;
 IF NOT FOUND OR job.country<>'RO' OR job.state<>'leased' THEN RAISE EXCEPTION 'RO handoff: invalid reservation'; END IF;
 SELECT * INTO STRICT policy FROM private.net_eu_engine1_ro_handoff_policy WHERE singleton FOR UPDATE;
 SELECT * INTO STRICT native_policy FROM private.net_ro_auto1_policy WHERE singleton FOR UPDATE;
 v_now:=clock_timestamp();
 IF NOT policy.enabled OR policy.expires_at<=v_now OR NOT native_policy.enabled OR NOT native_policy.refill_enabled
   OR native_policy.valid_until<=v_now THEN RAISE EXCEPTION 'RO handoff: disabled or expired'; END IF;
 SELECT count(*) INTO used FROM private.net_eu_engine1_ro_handoffs
   WHERE handed_off_at>=date_trunc('day',v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 SELECT coalesce(sum(received),0)+used INTO shared_used FROM private.net_ro_auto1_feed_pages
   WHERE completed_at>=date_trunc('day',v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 IF used>=least(policy.daily_cap,native_policy.daily_crawl_cap) OR shared_used>=5000 THEN
   RETURN jsonb_build_object('status','handoff_daily_cap','national_writes',0,'published',0);
 END IF;
 SELECT count(*) INTO backlog
 FROM private.network_web_research_seeds s
 LEFT JOIN private.net_ro_auto1_attempts a ON a.seed_id=s.id
 LEFT JOIN private.net_ro1_domain_verification_evidence e ON e.seed_id=s.id
 WHERE s.country_code='RO' AND s.source_kind IN ('overture_places','first_party_web')
  AND s.publication_status='not_published' AND s.claim_status='unclaimed'
  AND s.verification_status='web_sourced_unverified' AND s.source_url LIKE 'https://%'
  AND (a.seed_id IS NULL OR a.status IN ('leased','retry'))
  AND (e.seed_id IS NULL OR (e.verdict='source_unreachable' AND NOT e.published))
  AND NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_ro_guard_v g WHERE g.seed_id=s.id AND g.blocked)
  AND NOT EXISTS(SELECT 1 FROM public.network_netfast3_suppressed_domains x WHERE x.domain=s.canonical_domain)
  AND NOT EXISTS(SELECT 1 FROM public.network_companies c WHERE c.archived_at IS NULL AND c.website_domain=s.canonical_domain)
  AND NOT EXISTS(SELECT 1 FROM private.network_ro14c_publication_links l WHERE l.seed_id=s.id OR l.research_id=s.research_id);
 IF backlog>=policy.backlog_cap THEN RETURN jsonb_build_object('status','handoff_backlog_cap','national_writes',0,'published',0); END IF;
 prepared:=private.net_eu_engine1_prepare_handoff(p_token);
 IF prepared->>'status'='held' THEN RETURN prepared; END IF;
 IF prepared->>'status' IS DISTINCT FROM 'prepared_only' OR prepared->>'country' IS DISTINCT FROM 'RO' THEN
   RAISE EXCEPTION 'RO handoff: unprepared reservation';
 END IF;
 payload:=prepared->'native_payload'; release_name:=prepared->>'source_release';
 IF payload->>'domain' IS DISTINCT FROM job.domain OR payload->>'gers_id' IS DISTINCT FROM job.gers_id::text
    OR release_name IS NULL THEN RAISE EXCEPTION 'RO handoff: identity mismatch'; END IF;
 result:=private.net_eu_engine1_ro_stage_core(release_name,jsonb_build_array(payload));
 IF result->>'contract' IS DISTINCT FROM 'net-ro-overture1-v1'
    OR result->>'release' IS DISTINCT FROM release_name
    OR result->'received' IS DISTINCT FROM '1'::jsonb
    OR result->'new_leads' IS DISTINCT FROM '1'::jsonb
    OR result->'new_private_seeds' IS DISTINCT FROM '1'::jsonb
    OR result->'published' IS DISTINCT FROM '0'::jsonb
    OR NOT EXISTS(SELECT 1 FROM private.net_ro_overture_leads l
       WHERE l.dataset_release=release_name AND l.canonical_domain=job.domain AND l.gers_id=job.gers_id
         AND l.state='needs_first_party') THEN RAISE EXCEPTION 'RO handoff: native intake did not create exact lead and seed'; END IF;
 SELECT s.id INTO STRICT native_seed FROM private.network_web_research_seeds s
   WHERE s.country_code='RO' AND s.canonical_domain=job.domain
     AND s.research_id='NET-RO-OVERTURE-'||replace(job.gers_id::text,'-','')
     AND s.source_kind='overture_places' AND s.publication_status='not_published';
 IF clock_timestamp()>=least(job.lease_expires_at,policy.expires_at,native_policy.valid_until,
     (SELECT expires_at FROM private.net_eu_engine1_route_policy WHERE singleton))
   THEN RAISE EXCEPTION 'RO handoff: authorization expired during intake'; END IF;
 INSERT INTO private.net_eu_engine1_ro_handoffs(token,domain,gers_id,source_release,seed_id,handed_off_at)
   VALUES(p_token,job.domain,job.gers_id,release_name,native_seed,clock_timestamp());
 IF EXISTS(SELECT 1 FROM private.net_eu_engine1_ro_guard_v g WHERE g.seed_id=native_seed AND g.blocked) THEN
   RAISE EXCEPTION 'RO handoff: fresh catalog conflict';
 END IF;
 UPDATE private.net_eu_engine1_route_jobs SET state='handed_off',token=NULL,lease_expires_at=NULL
   WHERE token=p_token AND state='leased';
 IF NOT FOUND THEN RAISE EXCEPTION 'RO handoff: settlement failed'; END IF;
 UPDATE private.net_eu_engine1_route_attempts SET outcome='handed_off',finished_at=clock_timestamp()
   WHERE token=p_token AND outcome='claimed';
 IF NOT FOUND THEN RAISE EXCEPTION 'RO handoff: ledger settlement failed'; END IF;
 RETURN jsonb_build_object('status','handed_off','country','RO','national_writes',1,'published',0);
END;
$$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_handoff_ro(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Native verification retains the original service-role checks and caps.
-- Fresh guard is applied to claim and record; refill shares the native
-- 5000/day intake ledger with EU receipts without advancing its own cursor.
CREATE OR REPLACE FUNCTION public.net_ro_auto1_cycle(p_operation text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
<<cycle>>
DECLARE
  policy private.net_ro_auto1_policy%ROWTYPE;
  attempt private.net_ro_auto1_attempts%ROWTYPE;
  seed private.network_web_research_seeds%ROWTYPE;
  old_evidence private.net_ro1_domain_verification_evidence%ROWTYPE;
  row_item record;
  result_items jsonb := '[]'::jsonb;
  remaining integer;
  batch_limit integer;
  lease uuid;
  outcome text;
  official_url text;
  terms_url text;
  legal_name text;
  role_key text;
  summary text;
  rights_ok boolean;
  can_record boolean;
  preview jsonb;
  released jsonb;
  day_start timestamptz := date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
BEGIN
  IF current_user <> 'service_role' THEN
    RAISE EXCEPTION 'Romania cycle restricted to service role' USING ERRCODE='42501';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object'
      OR p_operation IS NULL OR p_operation NOT IN ('claim','record','release') THEN
    RAISE EXCEPTION 'Invalid Romania cycle request';
  END IF;
  -- Same serialization key for claim/record/release; no competing automatic lots.
  PERFORM pg_advisory_xact_lock(hashtext('NET-RO-AUTO1-CYCLE'));
  SELECT * INTO STRICT policy FROM private.net_ro_auto1_policy WHERE singleton;
  IF NOT policy.enabled OR policy.valid_until<=now() THEN
    RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','disabled','items','[]'::jsonb,'published',0);
  END IF;

  IF p_operation='claim' THEN
    batch_limit := coalesce((p_payload->>'limit')::integer,50);
    IF batch_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid batch limit'; END IF;
    SELECT greatest(0,policy.daily_crawl_cap-count(*)::integer) INTO remaining
      FROM private.net_ro_auto1_crawl_log WHERE claimed_at>=day_start;
    -- Recover expired leases, counting interrupted attempts. Retry after backoff,
    -- never spin or silently restart a four-attempt terminal item.
    UPDATE private.net_ro_auto1_crawl_log l SET finished_at=now(),outcome='lease_expired'
      FROM private.net_ro_auto1_attempts a WHERE a.lease_token=l.lease_token
        AND a.status='leased' AND a.lease_expires<=now() AND l.finished_at IS NULL;
    UPDATE private.net_ro_auto1_attempts SET
      status=CASE WHEN attempts>=4 THEN 'terminal' ELSE 'retry' END,
      next_attempt_at=CASE attempts WHEN 1 THEN now()+interval '1 day'
        WHEN 2 THEN now()+interval '3 days' WHEN 3 THEN now()+interval '7 days' ELSE NULL END,
      lease_token=NULL,lease_expires=NULL,last_outcome='lease_expired'
      WHERE status='leased' AND lease_expires<=now();
    FOR row_item IN
      SELECT s.id,s.canonical_domain FROM private.network_web_research_seeds s
      LEFT JOIN private.net_ro_auto1_attempts a ON a.seed_id=s.id
      LEFT JOIN private.net_ro1_domain_verification_evidence e ON e.seed_id=s.id
      WHERE s.country_code='RO' AND s.source_kind IN ('overture_places','first_party_web')
        AND s.publication_status='not_published' AND s.claim_status='unclaimed'
        AND s.verification_status='web_sourced_unverified'
        AND s.source_url LIKE 'https://%'
        AND (e.seed_id IS NULL OR (e.verdict='source_unreachable' AND NOT e.published
          AND e.checked_at<=now()-interval '1 day'))
        AND (a.seed_id IS NULL OR (a.status='retry' AND a.attempts<4 AND a.next_attempt_at<=now()))
        AND NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_ro_guard_v g WHERE g.seed_id=s.id AND g.blocked)
        AND NOT EXISTS(SELECT 1 FROM public.network_netfast3_suppressed_domains x WHERE x.domain=s.canonical_domain)
        AND NOT EXISTS(SELECT 1 FROM public.network_companies c WHERE c.archived_at IS NULL AND c.website_domain=s.canonical_domain)
        AND NOT EXISTS(SELECT 1 FROM private.network_ro14c_publication_links l WHERE l.seed_id=s.id OR l.research_id=s.research_id)
      ORDER BY CASE s.proposed_role WHEN 'processor_service_provider' THEN 0
        WHEN 'producer' THEN 1 WHEN 'end_user' THEN 2 ELSE 3 END,s.first_seen_at,s.id
      LIMIT least(remaining,batch_limit)
      FOR UPDATE OF s SKIP LOCKED
    LOOP
      lease:=gen_random_uuid();
      INSERT INTO private.net_ro_auto1_attempts(seed_id,attempts,status,lease_token,lease_expires,last_attempt_at)
        VALUES(row_item.id,1,'leased',lease,now()+interval '30 minutes',now())
      ON CONFLICT(seed_id) DO UPDATE SET attempts=private.net_ro_auto1_attempts.attempts+1,
        status='leased',lease_token=excluded.lease_token,lease_expires=excluded.lease_expires,
        last_attempt_at=now(),next_attempt_at=NULL;
      INSERT INTO private.net_ro_auto1_crawl_log(lease_token,seed_id) VALUES(lease,row_item.id);
      result_items:=result_items||jsonb_build_array(jsonb_build_object('seed_id',row_item.id,'domain',row_item.canonical_domain,'lease_token',lease));
    END LOOP;
    RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','ok','items',result_items,'published',0);
  END IF;

  IF p_operation='record' THEN
    SELECT * INTO attempt FROM private.net_ro_auto1_attempts
      WHERE seed_id=(p_payload->>'seed_id')::uuid FOR UPDATE;
    IF NOT FOUND OR attempt.status<>'leased' OR attempt.lease_token IS DISTINCT FROM (p_payload->>'lease_token')::uuid
      OR attempt.lease_expires<=now() THEN RAISE EXCEPTION 'Expired or invalid Romania lease'; END IF;
    SELECT * INTO STRICT seed FROM private.network_web_research_seeds WHERE id=attempt.seed_id FOR UPDATE;
    SELECT * INTO old_evidence FROM private.net_ro1_domain_verification_evidence WHERE seed_id=seed.id FOR UPDATE;
    outcome:=p_payload->>'outcome';
    IF outcome IS NULL OR outcome NOT IN ('supported','source_unreachable','insufficient_evidence') THEN
      RAISE EXCEPTION 'Invalid evidence outcome'; END IF;
    can_record := seed.country_code='RO' AND seed.claim_status='unclaimed'
      AND seed.publication_status='not_published' AND seed.verification_status='web_sourced_unverified'
      AND seed.source_kind IN ('first_party_web','overture_places')
      AND (old_evidence.seed_id IS NULL OR (old_evidence.verdict='source_unreachable' AND NOT old_evidence.published))
      AND NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_ro_guard_v g WHERE g.seed_id=seed.id AND g.blocked)
      AND NOT EXISTS(SELECT 1 FROM public.network_netfast3_suppressed_domains x WHERE x.domain=seed.canonical_domain)
      AND NOT EXISTS(SELECT 1 FROM public.network_companies c WHERE c.archived_at IS NULL AND c.website_domain=seed.canonical_domain)
      AND NOT EXISTS(SELECT 1 FROM private.network_ro14c_publication_links l WHERE l.seed_id=seed.id OR l.research_id=seed.research_id);
    IF NOT can_record THEN outcome:='held'; END IF;
    rights_ok:=false;
    IF outcome='supported' THEN
      official_url:=p_payload->>'source_url';
      terms_url:=p_payload->>'terms_source_url';
      legal_name:=btrim(p_payload->>'legal_name');
      role_key:=p_payload->>'role';
      IF official_url IS NULL OR length(official_url)>1200
        OR official_url !~ '^https://[a-z0-9.-]+/[^[:space:]<>?#]*$'
        OR split_part(official_url,'/',3) NOT IN (seed.canonical_domain,'www.'||seed.canonical_domain)
        OR legal_name IS NULL OR length(legal_name) NOT BETWEEN 7 AND 120 OR legal_name ~ '[@<>[:cntrl:]]'
        OR legal_name !~* '[[:space:]](s[.]?[[:space:]]*r[.]?[[:space:]]*l[.]?|s[.]?[[:space:]]*a[.]?)$'
        OR role_key IS NULL OR role_key NOT IN ('producer','processor_service_provider','trader_distributor','end_user')
      THEN RAISE EXCEPTION 'Invalid supported fact payload'; END IF;
      -- A policy attests narrow factual use, not a licence to any site content.
      -- No explicit terms source or a detected restriction = hold.
      rights_ok:=policy.minimal_facts_attested
        AND (p_payload->'terms_checked')='true'::jsonb
        AND (p_payload->'restriction_detected')='false'::jsonb
        AND terms_url IS NOT NULL AND length(terms_url)<=700
        AND terms_url ~ '^https://[a-z0-9.-]+/[^[:space:]<>?#]*$'
        AND split_part(terms_url,'/',3) IN (seed.canonical_domain,'www.'||seed.canonical_domain);
      rights_ok:=coalesce(rights_ok,false);
      summary:=CASE role_key WHEN 'producer' THEN 'Azienda industriale rumena attiva nella produzione di prodotti siderurgici.'
        WHEN 'processor_service_provider' THEN 'Azienda industriale rumena attiva nelle lavorazioni o costruzioni metalliche.'
        WHEN 'trader_distributor' THEN 'Azienda rumena attiva nella commercializzazione di prodotti siderurgici.'
        ELSE 'Azienda manifatturiera rumena utilizzatrice di prodotti metallici.' END;
      UPDATE private.network_web_research_seeds SET source_kind='first_party_web',
        display_name=legal_name,proposed_role=role_key,source_url=official_url,
        source_summary='NET-RO-AUTO1 structured official organization evidence; minimal factual profile only.',
        review_lane='web_profile_review_pending',updated_at=now() WHERE id=seed.id;
    END IF;
    IF outcome<>'held' THEN
      INSERT INTO private.net_ro1_domain_verification_evidence(
        seed_id,canonical_domain,source_kind,official_url,verdict,reason,identity_evidence,role_evidence,romania_evidence,
        verified_legal_name,public_activity_summary,identity_checked,role_checked,romania_checked,provenance_checked,
        rights_checked,permissions_checked,rights_basis,publisher_dry_run_passed,published)
      VALUES(seed.id,seed.canonical_domain,CASE WHEN outcome='supported' THEN 'first_party_web' ELSE seed.source_kind END,
        official_url,CASE WHEN outcome='supported' THEN 'evidence_supported_pending_gates' ELSE outcome END,
        'NET-RO-AUTO1 structured first-party v1: '||outcome,
        CASE WHEN outcome='supported' THEN 'Explicit corporate legalName on same-domain Organization node.' END,
        CASE WHEN outcome='supported' THEN 'Single unambiguous industry role from organization description: '||role_key END,
        CASE WHEN outcome='supported' THEN 'Romania explicitly declared in organization addressCountry.' END,
        legal_name,summary,outcome='supported',outcome='supported',outcome='supported',outcome='supported',
        rights_ok,rights_ok,CASE WHEN rights_ok THEN 'Attested minimal legal-person facts only; no protected source content, licence, personal data or technical capabilities. Terms examined at '||terms_url END,
        false,false)
      ON CONFLICT(seed_id) DO UPDATE SET checked_at=now(),source_kind=excluded.source_kind,official_url=excluded.official_url,
        verdict=excluded.verdict,reason=excluded.reason,identity_evidence=excluded.identity_evidence,
        role_evidence=excluded.role_evidence,romania_evidence=excluded.romania_evidence,
        verified_legal_name=excluded.verified_legal_name,public_activity_summary=excluded.public_activity_summary,
        identity_checked=excluded.identity_checked,role_checked=excluded.role_checked,romania_checked=excluded.romania_checked,
        provenance_checked=excluded.provenance_checked,rights_checked=excluded.rights_checked,
        permissions_checked=excluded.permissions_checked,rights_basis=excluded.rights_basis,
        publisher_dry_run_passed=false,publisher_preview_at=NULL,publisher_preview_fingerprint=NULL
      WHERE private.net_ro1_domain_verification_evidence.verdict='source_unreachable'
        AND NOT private.net_ro1_domain_verification_evidence.published;
    END IF;
    UPDATE private.net_ro_auto1_attempts SET
      status=CASE WHEN outcome='supported' AND rights_ok THEN 'supported'
        WHEN outcome IN ('supported','held') THEN 'held'
        WHEN outcome='source_unreachable' AND attempts<4 THEN 'retry' ELSE 'terminal' END,
      next_attempt_at=CASE WHEN outcome='source_unreachable' THEN
        CASE attempts WHEN 1 THEN now()+interval '1 day' WHEN 2 THEN now()+interval '3 days'
        WHEN 3 THEN now()+interval '7 days' END ELSE NULL END,
      lease_token=NULL,lease_expires=NULL,last_outcome=outcome WHERE seed_id=seed.id;
    UPDATE private.net_ro_auto1_crawl_log SET finished_at=now(),outcome=cycle.outcome
      WHERE lease_token=attempt.lease_token;
    RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','recorded','published',0);
  END IF;

  IF NOT policy.publication_enabled OR NOT policy.minimal_facts_attested THEN
    RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','publication_disabled','published',0);
  END IF;
  -- Same advisory lock as the existing publisher. Atomic preview and commit,
  -- same transaction, immutable evidence fingerprint and canonical-table lock.
  PERFORM pg_advisory_xact_lock(hashtext('NET-RO1-AUTO2-VERIFIED-PUBLISHER'));
  LOCK TABLE public.network_companies IN SHARE ROW EXCLUSIVE MODE;
  SELECT greatest(0,policy.daily_publish_cap-count(*)::integer) INTO remaining
  FROM (
    SELECT company_id FROM private.network_ro14c_publication_links WHERE published_at>=day_start
    UNION
    SELECT id FROM public.network_companies WHERE country_code='RO' AND created_at>=day_start
      AND publication_status='published'
  ) AS today_publications;
  IF remaining=0 THEN
    RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','daily_cap','published',0);
  END IF;
  -- Daily capacity matches IT AUTO3, while each transaction retains the
  -- existing RO AUTO2 maximum of 25 and the worker response contract.
  remaining:=least(remaining,25);
  preview:=private.net_ro1_auto2_publish_verified(remaining,false);
  IF (preview->>'eligible')::integer=0 THEN
    RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','empty','published',0);
  END IF;
  IF preview->>'mode'<>'preview' OR (preview->>'created_now')::integer<>0
    OR (preview->>'previewed')::integer IS DISTINCT FROM (preview->>'eligible')::integer THEN
    RAISE EXCEPTION 'Unexpected existing publisher preview';
  END IF;
  released:=private.net_ro1_auto2_publish_verified(remaining,true);
  IF released->>'mode'<>'commit' OR (released->>'created_now')::integer NOT BETWEEN 0 AND remaining THEN
    RAISE EXCEPTION 'Unexpected existing publisher commit';
  END IF;
  RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','released','published',(released->>'created_now')::integer);
END;
$$;

CREATE OR REPLACE FUNCTION public.net_ro_auto1_refill(
  p_operation text,p_release text,p_page integer DEFAULT NULL,
  p_observed integer DEFAULT NULL,p_items jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE
  policy private.net_ro_auto1_policy%ROWTYPE;
  next_page integer;
  backlog integer;
  received integer;
  daily_remaining integer;
  batch jsonb;
  response jsonb;
  v_leads integer:=0;
  v_seeds integer:=0;
  result_base jsonb:=jsonb_build_object('contract','net-ro-auto1-refill-v1','published',0);
  day_start timestamptz:=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
BEGIN
  IF current_user<>'service_role' THEN
    RAISE EXCEPTION 'Romania refill restricted to service role' USING ERRCODE='42501';
  END IF;
  IF p_operation IS NULL OR p_operation NOT IN ('plan','stage')
     OR p_release IS NULL OR p_release !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}[.][0-9]{1,4}$'
  THEN RAISE EXCEPTION 'Invalid refill request'; END IF;
  IF split_part(p_release,'.',1)::date < DATE '2026-11-18'
     OR split_part(p_release,'.',1)::date > (now() AT TIME ZONE 'UTC')::date
  THEN RAISE EXCEPTION 'Invalid refill release'; END IF;
  -- Same lock as reviewer claim and record. Page and source provenance commit
  -- atomically; an interrupted scan or failed stage cannot advance the cursor.
  PERFORM pg_advisory_xact_lock(hashtext('NET-RO-AUTO1-CYCLE'));
  SELECT * INTO STRICT policy FROM private.net_ro_auto1_policy WHERE singleton;
  IF NOT policy.enabled OR NOT policy.refill_enabled OR policy.valid_until<=now() THEN
    RETURN result_base||jsonb_build_object('status','disabled');
  END IF;
  SELECT coalesce(max(scan_page)+1,0) INTO next_page
    FROM private.net_ro_auto1_feed_pages WHERE dataset_release=p_release;
  IF EXISTS(SELECT 1 FROM private.net_ro_auto1_feed_pages
      WHERE dataset_release=p_release AND observed=0) THEN
    RETURN result_base||jsonb_build_object('status','release_exhausted');
  END IF;
  IF next_page>=32 THEN RETURN result_base||jsonb_build_object('status','scan_limit'); END IF;
  IF p_operation='stage' AND p_page IS DISTINCT FROM next_page THEN
    RETURN result_base||jsonb_build_object('status','stale_page','page',next_page);
  END IF;
  -- Include leased and delayed retry candidates in backlog. No recycling
  -- terminal or held evidence, no fake supply from already published domains.
  SELECT count(*)::integer INTO backlog
  FROM private.network_web_research_seeds s
  LEFT JOIN private.net_ro_auto1_attempts a ON a.seed_id=s.id
  LEFT JOIN private.net_ro1_domain_verification_evidence e ON e.seed_id=s.id
  WHERE s.country_code='RO' AND s.source_kind IN ('overture_places','first_party_web')
    AND s.publication_status='not_published' AND s.claim_status='unclaimed'
    AND s.verification_status='web_sourced_unverified' AND s.source_url LIKE 'https://%'
    AND (a.seed_id IS NULL OR a.status IN ('leased','retry'))
    AND NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_ro_guard_v g WHERE g.seed_id=s.id AND g.blocked)
    AND (e.seed_id IS NULL OR (e.verdict='source_unreachable' AND NOT e.published))
    AND NOT EXISTS(SELECT 1 FROM public.network_netfast3_suppressed_domains x WHERE x.domain=s.canonical_domain)
    AND NOT EXISTS(SELECT 1 FROM public.network_companies c WHERE c.archived_at IS NULL AND c.website_domain=s.canonical_domain)
    AND NOT EXISTS(SELECT 1 FROM private.network_ro14c_publication_links l WHERE l.seed_id=s.id OR l.research_id=s.research_id);
  IF backlog>=500 THEN RETURN result_base||jsonb_build_object('status','queue_sufficient','backlog',backlog); END IF;
  SELECT greatest(0,5000-coalesce(sum(fp.received),0)::integer) INTO daily_remaining
    FROM private.net_ro_auto1_feed_pages fp WHERE fp.completed_at>=day_start;
  daily_remaining:=greatest(0,daily_remaining-(SELECT count(*)::integer
    FROM private.net_eu_engine1_ro_guard_v g WHERE g.handed_off_at>=day_start));
  IF daily_remaining=0 THEN RETURN result_base||jsonb_build_object('status','daily_intake_cap'); END IF;
  IF p_operation='plan' THEN
    RETURN result_base||jsonb_build_object('status','ready','page',next_page,'backlog',backlog,'daily_remaining',daily_remaining);
  END IF;
  IF p_observed IS NULL OR p_observed NOT BETWEEN 0 AND 1280 OR p_items IS NULL OR jsonb_typeof(p_items)<>'array'
  THEN RAISE EXCEPTION 'Invalid refill page payload'; END IF;
  received:=jsonb_array_length(p_items);
  IF received>p_observed THEN RAISE EXCEPTION 'Invalid refill page count'; END IF;
  IF received>daily_remaining OR backlog+received>2000 THEN
    RETURN result_base||jsonb_build_object('status','capacity_hold','page',next_page);
  END IF;
  IF (SELECT count(DISTINCT value->>'domain') FROM jsonb_array_elements(p_items))<>received
     OR (SELECT count(DISTINCT value->>'gers_id') FROM jsonb_array_elements(p_items))<>received
     OR EXISTS(
       SELECT 1 FROM jsonb_to_recordset(p_items) x(
         domain text,website text,category text,source_taxonomy text,source_dataset text,license text
       ) WHERE x.domain IS NULL OR x.website IS DISTINCT FROM ('https://'||x.domain||'/')
         OR x.license IS DISTINCT FROM 'CDLA-Permissive-2.0'
         OR lower(coalesce(x.source_dataset,'')) NOT IN ('meta','microsoft','uberall','brightquery','krick','pinmeto','opentravel','birdeye','dac')
         OR x.category IS NULL OR x.category IS DISTINCT FROM CASE x.source_taxonomy
           WHEN 'iron_fabricator' THEN 'metal_fabricator'
           WHEN 'steel_fabricator' THEN 'metal_fabricator'
           WHEN 'welder' THEN 'welding_service'
           WHEN 'laser_cutting_service' THEN 'metal_processing'
           WHEN 'sheet_metal_contractor' THEN 'sheet_metal_fabricator'
           WHEN 'turnery' THEN 'machine_shop'
           WHEN 'industrial_equipment_manufacturer' THEN 'metalworking'
           WHEN 'machinery_and_tool_manufacturer' THEN 'metalworking'
           WHEN 'metal_fabricator' THEN 'metal_fabricator'
           WHEN 'sheet_metal_fabricator' THEN 'sheet_metal_fabricator'
           WHEN 'metal_supplier' THEN 'metal_supplier'
           WHEN 'steel_mill' THEN 'steel_mill'
           WHEN 'steel_supplier' THEN 'steel_supplier'
           WHEN 'machine_shop' THEN 'machine_shop'
           WHEN 'welding_service' THEN 'welding_service'
           WHEN 'metal_processing' THEN 'metal_processing'
           WHEN 'metalworking' THEN 'metalworking'
           ELSE NULL END
     ) THEN RAISE EXCEPTION 'Invalid refill provenance or duplicate items'; END IF;
  FOR batch IN
    SELECT jsonb_agg(value ORDER BY ord)
    FROM jsonb_array_elements(p_items) WITH ORDINALITY AS x(value,ord)
    WHERE NOT EXISTS(SELECT 1 FROM public.network_companies c WHERE c.archived_at IS NULL AND c.website_domain=x.value->>'domain')
      AND NOT EXISTS(SELECT 1 FROM public.network_netfast3_suppressed_domains d WHERE d.domain=x.value->>'domain')
    GROUP BY (ord-1)/100 ORDER BY (ord-1)/100
  LOOP
    response:=public.net_ro_overture1_stage(p_release,batch);
    IF response->>'contract' IS DISTINCT FROM 'net-ro-overture1-v1'
       OR response->>'release' IS DISTINCT FROM p_release
       OR (response->>'received')::integer IS DISTINCT FROM jsonb_array_length(batch)
       OR (response->>'published')::integer IS DISTINCT FROM 0
       OR coalesce((response->>'new_leads')::integer,-1) NOT BETWEEN 0 AND jsonb_array_length(batch)
       OR coalesce((response->>'new_private_seeds')::integer,-1) NOT BETWEEN 0 AND jsonb_array_length(batch)
    THEN RAISE EXCEPTION 'Unexpected existing discovery stage contract'; END IF;
    v_leads:=v_leads+(response->>'new_leads')::integer;
    v_seeds:=v_seeds+(response->>'new_private_seeds')::integer;
  END LOOP;
  INSERT INTO private.net_ro_auto1_feed_pages(dataset_release,scan_page,observed,received,new_leads,new_seeds)
    VALUES(p_release,next_page,p_observed,received,v_leads,v_seeds);
  INSERT INTO private.net_ro_auto1_feed_provenance(dataset_release,canonical_domain,gers_id,source_taxonomy,scan_page)
    SELECT p_release,l.canonical_domain,l.gers_id,x.source_taxonomy,next_page
    FROM jsonb_to_recordset(p_items) x(domain text,gers_id uuid,category text,source_taxonomy text)
    JOIN private.net_ro_overture_leads l ON l.dataset_release=p_release AND l.canonical_domain=x.domain
      AND l.gers_id=x.gers_id AND l.place_category=x.category
    ON CONFLICT DO NOTHING;
  RETURN result_base||jsonb_build_object('status','staged','page',next_page,'observed',p_observed,
    'received',received,'new_leads',v_leads,'new_private_seeds',v_seeds);
END;
$$;

-- The actual AUTO2 publisher cannot select EU-origin seeds in this phase.
CREATE OR REPLACE FUNCTION private.net_ro1_auto2_publish_verified(
  p_max integer DEFAULT 4,
  p_commit boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $fn$
DECLARE
  v_limit integer := greatest(1,least(coalesce(p_max,4),25));
  v_ready integer := 0;
  v_inserted integer := 0;
  v_previewed integer := 0;
  v_row record;
  v_company_id uuid;
  v_role_id uuid;
  v_assertion_id uuid;
  v_fingerprint text;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('NET-RO1-AUTO2-VERIFIED-PUBLISHER')
  );
  IF coalesce(p_commit,false) THEN
    LOCK TABLE public.network_companies IN SHARE ROW EXCLUSIVE MODE;
  END IF;

  FOR v_row IN
    SELECT s.id AS seed_id,s.research_id,s.canonical_domain,s.proposed_role,
           s.source_url,e.official_url,e.verified_legal_name,
           e.public_activity_summary,e.rights_basis,
           e.publisher_dry_run_passed,e.publisher_preview_at,
           e.publisher_preview_fingerprint
    FROM private.network_web_research_seeds s
    JOIN private.net_ro1_domain_verification_evidence e ON e.seed_id=s.id
    WHERE s.country_code='RO'
      AND s.source_kind='first_party_web'
      AND s.publication_status='not_published'
      AND s.claim_status='unclaimed'
      AND s.verification_status='web_sourced_unverified'
      AND s.source_url ~ '^https://'
      AND NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_ro_guard_v g WHERE g.seed_id=s.id)
      AND e.official_url ~ '^https://'
      AND e.verdict='evidence_supported_pending_gates'
      AND e.provenance_checked
      AND e.rights_checked
      AND e.permissions_checked
      AND e.identity_checked
      AND e.role_checked
      AND e.romania_checked
      AND NOT e.published
      AND e.verified_legal_name IS NOT NULL
      AND e.public_activity_summary IS NOT NULL
      AND e.rights_basis IS NOT NULL
      AND char_length(btrim(e.verified_legal_name)) BETWEEN 3 AND 255
      AND char_length(btrim(e.public_activity_summary)) BETWEEN 30 AND 350
      AND char_length(btrim(e.rights_basis)) BETWEEN 30 AND 1000
      AND e.verified_legal_name !~ '[<>@]'
      AND e.public_activity_summary !~ '[<>@]'
      AND s.proposed_role IN ('producer','processor_service_provider',
                              'trader_distributor','end_user')
      AND NOT EXISTS(
        SELECT 1 FROM public.network_netfast3_suppressed_domains x
        WHERE x.domain=s.canonical_domain
      )
      AND NOT EXISTS(
        SELECT 1 FROM private.network_ro14c_publication_links l
        WHERE l.seed_id=s.id OR l.research_id=s.research_id
      )
      AND NOT EXISTS(
        SELECT 1 FROM public.network_companies c
        WHERE c.country_code='RO' AND c.archived_at IS NULL
          AND (
            c.website_domain=s.canonical_domain OR
            pg_catalog.regexp_replace(pg_catalog.lower(c.legal_name),
                   '[^[:alnum:]]','','g')=
            pg_catalog.regexp_replace(pg_catalog.lower(e.verified_legal_name),
                   '[^[:alnum:]]','','g')
          )
      )
      AND NOT EXISTS(
        SELECT 1 FROM private.network_web_research_seeds other
        WHERE other.country_code='RO' AND other.id<>s.id
          AND pg_catalog.regexp_replace(pg_catalog.lower(other.display_name),
                  '[^[:alnum:]]','','g')=
              pg_catalog.regexp_replace(pg_catalog.lower(e.verified_legal_name),
                  '[^[:alnum:]]','','g')
      )
    ORDER BY CASE s.proposed_role
               WHEN 'producer' THEN 0
               WHEN 'processor_service_provider' THEN 1
               WHEN 'trader_distributor' THEN 2
               ELSE 3 END,
             s.canonical_domain
    LIMIT v_limit
  LOOP
    v_ready:=v_ready+1;
    v_fingerprint := pg_catalog.md5(pg_catalog.concat_ws('|',
      v_row.canonical_domain,v_row.verified_legal_name,
      v_row.proposed_role,v_row.official_url,
      v_row.public_activity_summary,v_row.rights_basis));

    SELECT id INTO v_role_id FROM public.network_company_roles
    WHERE canonical_key=v_row.proposed_role AND status='active';
    IF v_role_id IS NULL THEN
      RAISE EXCEPTION 'NET-RO1-AUTO2: active role missing (%)',
        v_row.proposed_role;
    END IF;

    IF NOT coalesce(p_commit,false) THEN
      UPDATE private.net_ro1_domain_verification_evidence
      SET publisher_dry_run_passed=true,
          publisher_preview_at=now(),
          publisher_preview_fingerprint=v_fingerprint
      WHERE seed_id=v_row.seed_id;
      v_previewed:=v_previewed+1;
      CONTINUE;
    END IF;

    IF NOT v_row.publisher_dry_run_passed
       OR v_row.publisher_preview_at IS NULL
       OR v_row.publisher_preview_at < now()-interval '48 hours'
       OR v_row.publisher_preview_fingerprint IS DISTINCT FROM v_fingerprint
    THEN
      RAISE EXCEPTION 'NET-RO1-AUTO2: stale or absent preview for %',
        v_row.canonical_domain;
    END IF;

    -- Recheck immediately before each insert. The initial cursor can
    -- contain two different seeds that resolve to the SAME canonical entity;
    -- an earlier insertion in this very transaction must block the latter.
    IF EXISTS(
      SELECT 1 FROM public.network_companies c
      WHERE c.country_code='RO'
        AND c.archived_at IS NULL
        AND (
          c.website_domain=v_row.canonical_domain OR
          pg_catalog.regexp_replace(pg_catalog.lower(c.legal_name),
              '[^[:alnum:]]','','g') =
          pg_catalog.regexp_replace(pg_catalog.lower(v_row.verified_legal_name),
              '[^[:alnum:]]','','g')
        )
    ) OR EXISTS(
      SELECT 1 FROM public.network_netfast3_suppressed_domains d
      WHERE d.domain=v_row.canonical_domain
    ) THEN
      CONTINUE;
    END IF;

    INSERT INTO public.network_companies(
      legal_name,country_code,website_url,website_domain,description,
      publication_status,claimed_status,verification_status
    ) VALUES (
      v_row.verified_legal_name,'RO',
      'https://'||v_row.canonical_domain,v_row.canonical_domain,
      v_row.public_activity_summary,'published','unclaimed','unverified'
    ) RETURNING id INTO v_company_id;

    INSERT INTO public.network_data_assertions(
      entity_type,entity_id,field_path,asserted_value,
      source_type,source_reference,ownership_type,
      asserted_by,confidence,review_state
    ) VALUES (
      'company',v_company_id,'net_ro1_auto2_web_profile',
      pg_catalog.jsonb_build_object(
        'research_id',v_row.research_id,
        'role_key',v_row.proposed_role,
        'official_url',v_row.official_url,
        'rights_basis_reviewed',true,
        'company_claimed',false,
        'company_verified',false,
        'technical_capabilities_verified',false
      ),
      'public_web',v_row.official_url,'platform_curated',
      NULL,0.70,'accepted'
    ) RETURNING id INTO v_assertion_id;

    INSERT INTO public.network_company_role_assignments(
      company_id,role_id,is_primary,source_assertion_id
    ) VALUES (v_company_id,v_role_id,true,v_assertion_id);

    INSERT INTO private.network_ro14c_publication_links(
      research_id,seed_id,company_id,published_source_url,publication_wave
    ) VALUES (
      v_row.research_id,v_row.seed_id,v_company_id,
      v_row.official_url,'NET-RO1-AUTO2'
    );

    UPDATE private.net_ro1_domain_verification_evidence
    SET published=true
    WHERE seed_id=v_row.seed_id;
    v_inserted:=v_inserted+1;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'wave','NET-RO1-AUTO2',
    'mode', CASE WHEN coalesce(p_commit,false) THEN 'commit' ELSE 'preview' END,
    'eligible',v_ready,
    'previewed',v_previewed,
    'created_now',v_inserted,
    'requires_all_gates',true
  );
END;
$fn$;


-- Also fence the native publication-link write, including legacy fixed
-- batch publishers. Their transactions must roll back rather than create
-- an EU publication receipt before the dedicated publication gate exists.
CREATE FUNCTION private.net_eu_engine1_ro_publication_fence()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM private.net_eu_engine1_ro_guard_v g WHERE g.seed_id=NEW.seed_id)
   THEN RAISE EXCEPTION 'EU RO publication not authorized'; END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_ro_publication_fence() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER net_eu_engine1_ro_publication_fence BEFORE INSERT OR UPDATE OF seed_id
 ON private.network_ro14c_publication_links FOR EACH ROW
 EXECUTE FUNCTION private.net_eu_engine1_ro_publication_fence();

-- Preserve DE self-reobservation; RO self-exemption uses fresh shared
-- catalog view and exact receipt, without removing any conflict evidence.
CREATE OR REPLACE FUNCTION private.net_eu_engine1_stage_window(p_report jsonb,p_commit boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $fn$
DECLARE
  v_country text; v_release text; v_page integer; v_observed integer;
  v_valid integer; v_held integer; v_count integer; v_max integer;
  v_manifest jsonb; v_conflicts jsonb; v_all jsonb; v_old private.net_eu_engine1_windows%ROWTYPE;
  v_policy private.net_eu_engine1_policy%ROWTYPE;
  v_item jsonb; v_domain text; v_gers uuid; v_disposition text;
  v_inserted integer := 0; v_step integer; v_used bigint; v_hold integer;
  v_offset integer; v_domains text[]; v_now timestamptz; v_decisions jsonb := '{}'::jsonb;
  v_blocked constant text[] := ARRAY['facebook.com','linkedin.com','instagram.com',
    'youtube.com','google.com','google.it','paginegialle.it','europages.com','kompass.com',
    'wordpress.com','wixsite.com','blogspot.com','goo.gl','bit.ly','tinyurl.com','t.co',
    'lnkd.in','ow.ly','cutt.ly','rb.gy','linktr.ee','tiktok.com','wix.com'];
BEGIN
  IF p_commit IS DISTINCT FROM true OR jsonb_typeof(p_report) IS DISTINCT FROM 'object'
    OR pg_column_size(p_report)>3000000 THEN
    RAISE EXCEPTION 'EU intake: explicit bounded commit required';
  END IF;
  v_country:=p_report->>'country'; v_release:=p_report->>'release';
  IF NOT coalesce(v_country IN ('RO','DE') AND v_release ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}[.][0-9]{1,4}$'
    AND split_part(v_release,'.',1)::date BETWEEN DATE '2026-11-18' AND (now() AT TIME ZONE 'UTC')::date
    AND p_report->>'contract'='net-eu-overture-complete-v1'
    AND p_report->'staged'='0'::jsonb AND p_report->'published'='0'::jsonb
    AND p_report->'first_party_required'='true'::jsonb
    AND p_report->'cross_catalog_dedup_required'='true'::jsonb
    AND jsonb_typeof(p_report->'candidates')='array'
    AND jsonb_typeof(p_report->'conflicting_pointers')='array',false) THEN
    RAISE EXCEPTION 'EU intake: invalid source contract';
  END IF;
  -- Require JSON integers, not numeric strings or coerced booleans.
  IF EXISTS (SELECT 1 FROM unnest(ARRAY['page','observed_places','valid_pointers',
      'held_conflicting_pairs','eligible_unique_pointers','returned_candidates']) AS k(key)
    WHERE jsonb_typeof(p_report->k.key) IS DISTINCT FROM 'number'
       OR NOT coalesce((p_report->>k.key) ~ '^[0-9]{1,5}$',false)) THEN
    RAISE EXCEPTION 'EU intake: invalid report counters';
  END IF;
  v_page:=(p_report->>'page')::integer; v_observed:=(p_report->>'observed_places')::integer;
  v_valid:=(p_report->>'valid_pointers')::integer; v_held:=(p_report->>'held_conflicting_pairs')::integer;
  v_count:=jsonb_array_length(p_report->'candidates');
  v_max:=CASE v_country WHEN 'RO' THEN 1280 ELSE 2560 END;
  IF NOT coalesce(v_page BETWEEN 0 AND CASE v_country WHEN 'RO' THEN 3 ELSE 7 END
    AND p_report->'checkpoint_key'=jsonb_build_array('net-eu-discovery-plan-v1',v_country,v_release,v_page)
    AND v_observed<=v_max AND v_valid<=v_observed AND v_count+v_held<=v_valid
    AND jsonb_array_length(p_report->'conflicting_pointers')=v_held
    AND v_count=(p_report->>'eligible_unique_pointers')::integer
    AND v_count=(p_report->>'returned_candidates')::integer,false) THEN
    RAISE EXCEPTION 'EU intake: truncated or invalid complete window';
  END IF;

  v_all:=(p_report->'candidates')||(p_report->'conflicting_pointers');
  FOR v_item IN SELECT value FROM jsonb_array_elements(v_all) LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'EU intake: invalid pointer';
    END IF;
    v_domain:=v_item->>'domain';
    IF NOT coalesce(
      v_item - ARRAY['gers_id','domain','website','country_hint','category_hint',
        'source_primary_taxonomy','source_dataset','source_license','source_release',
        'source_window','search_tile','discovery_confidence','status']='{}'::jsonb
      AND length(v_domain)<=253 AND v_domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z]{2,24}$'
      AND v_domain NOT LIKE 'www.%'
      AND NOT EXISTS (SELECT 1 FROM unnest(string_to_array(v_domain,'.')) part
        WHERE part IN ('localhost','local','internal'))
      AND substring(v_domain FROM '[.]([a-z]+)$') IN ('ro','com','eu','net','org','de','it','fr','co','info','biz','global','group','industry')
      AND NOT EXISTS(SELECT 1 FROM unnest(v_blocked) b
        WHERE v_domain=b OR right(v_domain,length(b)+1)='.'||b)
      AND v_item->>'website'='https://'||v_domain||'/'
      AND (v_item->>'gers_id') ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
      AND v_item->>'country_hint'=v_country AND v_item->>'source_release'=v_release
      AND v_item->'source_window'=to_jsonb(v_page)
      AND v_item->>'status'='research_only'
      AND v_item->>'source_dataset' IN ('meta','microsoft','uberall','brightquery','krick','pinmeto','opentravel','birdeye','dac')
      AND v_item->>'source_license'='CDLA-Permissive-2.0'
      AND v_item->>'category_hint' IN ('metal_fabricator','sheet_metal_fabricator','metal_supplier','steel_mill',
        'steel_supplier','machine_shop','welding_service','metal_processing','metalworking','iron_fabricator',
        'steel_fabricator','welder','laser_cutting_service','sheet_metal_contractor','turnery',
        'industrial_equipment_manufacturer','machinery_and_tool_manufacturer')
      AND (v_item->'source_primary_taxonomy'='null'::jsonb OR
        (jsonb_typeof(v_item->'source_primary_taxonomy')='string' AND
        (v_item->>'source_primary_taxonomy') ~ '^[a-z0-9_]{1,120}$'))
      AND (v_item->>'search_tile') ~ CASE v_country WHEN 'RO' THEN '^[01]-[0-3]$' ELSE '^[0-3]-[0-3]$' END
      AND jsonb_typeof(v_item->'discovery_confidence')='number'
      AND (v_item->>'discovery_confidence')::numeric BETWEEN 0.75 AND 1.0,false) THEN
      RAISE EXCEPTION 'EU intake: invalid research pointer';
    END IF;
  END LOOP;
  IF (SELECT count(DISTINCT value->>'domain') FROM jsonb_array_elements(p_report->'candidates'))<>v_count
    OR (SELECT count(DISTINCT value->>'gers_id') FROM jsonb_array_elements(p_report->'candidates'))<>v_count THEN
    RAISE EXCEPTION 'EU intake: ambiguous manifest; hold upstream';
  END IF;
  -- Each held pair must actually conflict with a different pair in the
  -- same manifest; eligible and conflict identities cannot overlap.
  IF (SELECT count(DISTINCT (value->>'domain',value->>'gers_id'))
      FROM jsonb_array_elements(p_report->'conflicting_pointers'))<>v_held
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_report->'conflicting_pointers') c
      WHERE NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_report->'conflicting_pointers') d
        WHERE (d->>'domain',d->>'gers_id')<>(c->>'domain',c->>'gers_id')
          AND (d->>'domain'=c->>'domain' OR d->>'gers_id'=c->>'gers_id')))
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_report->'candidates') c
      JOIN jsonb_array_elements(p_report->'conflicting_pointers') d
        ON c->>'domain'=d->>'domain' OR c->>'gers_id'=d->>'gers_id') THEN
    RAISE EXCEPTION 'EU intake: inconsistent conflict manifest';
  END IF;
  SELECT coalesce(jsonb_agg(value ORDER BY value->>'domain',value->>'gers_id'),'[]'::jsonb)
    INTO v_manifest FROM jsonb_array_elements(p_report->'candidates');
  SELECT coalesce(jsonb_agg(value ORDER BY value->>'domain',value->>'gers_id'),'[]'::jsonb)
    INTO v_conflicts FROM jsonb_array_elements(p_report->'conflicting_pointers');
  v_all:=v_manifest||v_conflicts;

  -- A singleton row lock serializes cap accounting and cross-window intake.
  -- This is not a shared national-worker lock; adapters must revalidate at handoff.
  SELECT * INTO STRICT v_policy FROM private.net_eu_engine1_policy WHERE singleton FOR UPDATE;
  v_now:=clock_timestamp();
  IF NOT v_policy.intake_enabled OR v_policy.expires_at IS NULL
      OR v_policy.expires_at<=v_now THEN
    RAISE EXCEPTION 'EU intake: disabled or expired';
  END IF;
  SELECT * INTO v_old FROM private.net_eu_engine1_windows
    WHERE provider='overture' AND contract='net-eu-discovery-plan-v1'
      AND release=v_release AND country=v_country AND page=v_page;
  IF FOUND THEN
    IF v_old.manifest IS DISTINCT FROM v_manifest OR v_old.conflict_manifest IS DISTINCT FROM v_conflicts
      OR v_old.observed_count<>v_observed
      OR v_old.valid_count<>v_valid OR v_old.held_source_pairs<>v_held THEN
      RAISE EXCEPTION 'EU intake: conflicting checkpoint replay';
    END IF;
    RETURN jsonb_build_object('replayed',true,'new_queue_rows',0,'published',0);
  END IF;
  SELECT coalesce(sum(candidate_count+held_source_pairs),0) INTO v_used FROM private.net_eu_engine1_windows
    WHERE committed_at >= (date_trunc('day',v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC');
  IF v_used+v_count+v_held>v_policy.daily_candidate_cap THEN
    RAISE EXCEPTION 'EU intake: daily candidate budget exceeded';
  END IF;

  -- Updating the locked row also forces a stale REPEATABLE READ transaction
  -- to abort rather than read stale cap accounting. Replay does not update it.
  UPDATE private.net_eu_engine1_policy SET lock_version=lock_version+1 WHERE singleton;

  -- Serialize RO evidence changes against native claim/record and intake.
  -- EU singleton was acquired first; native RO never acquires the EU lock.
  PERFORM pg_advisory_xact_lock(hashtext('NET-RO-AUTO1-CYCLE'));

  -- Reuse the maintenance-only, existing cross-catalog/suppression reconciler
  -- in bounded chunks (<=250). The DE-specific label is just a hold reason.
  -- No optional catalog fallback: if any dependency is missing, rollback.
  FOR v_offset IN SELECT generate_series(0,v_count-1,250) LOOP
    SELECT array_agg(value->>'domain' ORDER BY ord) INTO v_domains
      FROM jsonb_array_elements(v_manifest) WITH ORDINALITY AS a(value,ord)
      WHERE ord>v_offset AND ord<=v_offset+250;
    SELECT v_decisions || coalesce(jsonb_object_agg(domain,disposition),'{}'::jsonb)
      INTO v_decisions FROM private.net_de_overture1_reconcile(v_domains);
  END LOOP;
  IF (SELECT count(*) FROM jsonb_object_keys(v_decisions))<>v_count THEN
    RAISE EXCEPTION 'EU intake: incomplete reconciliation';
  END IF;
  FOR v_item IN SELECT value FROM jsonb_array_elements(v_manifest) LOOP
    v_domain:=v_item->>'domain'; v_gers:=(v_item->>'gers_id')::uuid;
    v_disposition:=v_decisions->>v_domain;
    IF v_disposition IS NULL THEN RAISE EXCEPTION 'EU intake: missing decision'; END IF;
    IF v_disposition='net_new_domain' AND (EXISTS (SELECT 1 FROM private.net_it_overture_provenance WHERE overture_gers_id::text=v_gers::text)
       OR EXISTS (SELECT 1 FROM private.net_ro_overture_leads WHERE gers_id::text=v_gers::text)
       OR EXISTS (SELECT 1 FROM private.net_de_overture_leads WHERE gers_id::text=v_gers::text)) THEN
      v_disposition:='national_gers_hold';
    END IF;
    INSERT INTO private.net_eu_engine1_queue(country,domain,gers_id,first_release,first_page,state,disposition)
      VALUES(v_country,v_domain,v_gers,v_release,v_page,
        CASE WHEN v_disposition='net_new_domain' THEN 'awaiting_adapter' ELSE 'held' END,v_disposition)
      ON CONFLICT(country,domain,gers_id) DO NOTHING;
    GET DIAGNOSTICS v_step=ROW_COUNT;
    v_inserted:=v_inserted+v_step;
    -- Exact re-observation of our own DE handoff is not a new identity
    -- conflict. Never exempt suppression, other catalogs or mismatched GERS.
    IF v_country='DE' AND v_disposition='already_in_de_queue'
      AND EXISTS(SELECT 1 FROM private.net_eu_engine1_de_handoffs h
        JOIN private.net_de_overture_leads l ON l.canonical_domain=h.domain AND l.gers_id=h.gers_id
        WHERE h.domain=v_domain AND h.gers_id=v_gers)
      AND NOT EXISTS(SELECT 1 FROM private.net_it_overture_provenance WHERE overture_gers_id::text=v_gers::text)
      AND NOT EXISTS(SELECT 1 FROM private.net_ro_overture_leads WHERE gers_id::text=v_gers::text)
    THEN
      CONTINUE;
    END IF;
    -- Ignore only our own exact RO lead and seed, never a competing
    -- catalog, changed identity, opt-out or held evidence.
    IF v_country='RO' AND EXISTS (
      SELECT 1 FROM private.net_eu_engine1_ro_handoffs h
      JOIN private.net_eu_engine1_ro_guard_v g ON g.seed_id=h.seed_id
      WHERE h.domain=v_domain AND h.gers_id=v_gers AND NOT g.blocked
    ) THEN
      CONTINUE;
    END IF;
    IF v_disposition<>'net_new_domain' THEN
      UPDATE private.net_eu_engine1_queue SET state='held',disposition=v_disposition
        WHERE country=v_country AND domain=v_domain AND gers_id=v_gers AND state<>'held';
    END IF;
  END LOOP;
  -- Persist contradictory source evidence as held rows only. A matching
  -- existing eligible row must be downgraded, never left claimable. Held
  -- rows are not reactivated by a later isolated observation.
  FOR v_item IN SELECT value FROM jsonb_array_elements(v_conflicts) LOOP
    v_domain:=v_item->>'domain'; v_gers:=(v_item->>'gers_id')::uuid;
    INSERT INTO private.net_eu_engine1_queue(country,domain,gers_id,first_release,first_page,state,disposition)
      VALUES(v_country,v_domain,v_gers,v_release,v_page,'held','source_identity_conflict')
      ON CONFLICT(country,domain,gers_id) DO NOTHING;
    GET DIAGNOSTICS v_step=ROW_COUNT;
    v_inserted:=v_inserted+v_step;
    UPDATE private.net_eu_engine1_queue SET state='held',disposition='source_identity_conflict'
      WHERE country=v_country AND domain=v_domain AND gers_id=v_gers AND state='awaiting_adapter';
  END LOOP;
  -- Preserve all identities, hold both sides of any new ambiguous relation.
  -- Include parent/subdomain conflicts even across reconciliation chunks.
  WITH incoming AS MATERIALIZED (
    SELECT v_country AS country,value->>'domain' AS domain,
      (value->>'gers_id')::uuid AS gers_id FROM jsonb_array_elements(v_all)
  ), conflicts AS MATERIALIZED (
    SELECT i.country AS ic,i.domain AS id,i.gers_id AS ig,
      q.country AS qc,q.domain AS qd,q.gers_id AS qg
    FROM incoming i JOIN private.net_eu_engine1_queue q
      ON (q.country,q.domain,q.gers_id)<>(i.country,i.domain,i.gers_id)
      AND (q.gers_id=i.gers_id OR q.domain=i.domain
        OR right(q.domain,length(i.domain)+1)='.'||i.domain
        OR right(i.domain,length(q.domain)+1)='.'||q.domain)
  ), affected AS (
    SELECT ic AS country,id AS domain,ig AS gers_id FROM conflicts
    UNION SELECT qc,qd,qg FROM conflicts
  )
  UPDATE private.net_eu_engine1_queue q SET state='held',disposition='eu_identity_conflict'
    FROM affected a WHERE (q.country,q.domain,q.gers_id)=(a.country,a.domain,a.gers_id)
      AND q.state='awaiting_adapter';
  INSERT INTO private.net_eu_engine1_windows(provider,contract,release,country,page,
    observed_count,valid_count,held_source_pairs,candidate_count,manifest,conflict_manifest,committed_at)
    VALUES('overture','net-eu-discovery-plan-v1',v_release,v_country,v_page,
      v_observed,v_valid,v_held,v_count,v_manifest,v_conflicts,v_now);
  SELECT count(*) INTO v_hold FROM private.net_eu_engine1_queue q
    JOIN jsonb_array_elements(v_all) m ON q.country=v_country
      AND q.domain=m->>'domain' AND q.gers_id=(m->>'gers_id')::uuid
    WHERE q.state='held';
  RETURN jsonb_build_object('replayed',false,'new_queue_rows',v_inserted,
    'window_candidates',v_count,'source_conflicts',v_held,'held',v_hold,'published',0);
END;
$fn$;
