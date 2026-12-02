-- NET-DE-AUTO1.B review candidate. NOT a migration, NOT applied.
-- Execute/install only through the authorized maintenance path, after isolated
-- SQL acceptance and protected release. No changes to the IT or RO pipelines.
-- All records are research pointers; a proposed_role in the existing seed
-- table is NOT NULL, so no fictitious role is assigned just to create a seed.
-- Future first-party evidence is required before that table is populated.
BEGIN;

CREATE TABLE private.net_de_overture_leads (
    canonical_domain text PRIMARY KEY,
    gers_id uuid NOT NULL UNIQUE,
    dataset_release text NOT NULL,
    source_dataset text NOT NULL,
    source_license text NOT NULL CHECK (source_license = 'CDLA-Permissive-2.0'),
    source_url text NOT NULL DEFAULT 'https://docs.overturemaps.org/guides/places/',
    category_hint text NOT NULL CHECK (category_hint IN (
      'metal_fabricator','sheet_metal_fabricator','metal_supplier','steel_mill',
      'steel_supplier','machine_shop','welding_service','metal_processing',
      'metalworking','keyword_industrial_hint')),
    discovery_longitude numeric NOT NULL CHECK (discovery_longitude BETWEEN 5.8 AND 15.1),
    discovery_latitude numeric NOT NULL CHECK (discovery_latitude BETWEEN 47.2 AND 55.1),
    confidence numeric NOT NULL CHECK (confidence BETWEEN 0.75 AND 1),
    first_seen_at timestamptz NOT NULL DEFAULT now(),
    state text NOT NULL DEFAULT 'needs_first_party' CHECK (state = 'needs_first_party'),
    CHECK (canonical_domain ~ '^[a-z0-9][a-z0-9.-]*[.][a-z]{2,24}$'
      AND canonical_domain NOT LIKE '%..%')
);
ALTER TABLE private.net_de_overture_leads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_de_overture_leads FROM PUBLIC, anon, authenticated, service_role;

-- Read-only preflight. Run with the maintenance role: the existing service
-- role lacks SELECT on several of these private catalogs. Do not grant it
-- broad access to unrelated queues to make this function pass.
CREATE FUNCTION private.net_de_overture1_reconcile(p_domains text[])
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
    UNION ALL SELECT d.canonical_domain,'already_in_de_queue','de_overture',5 FROM private.net_de_overture_leads d
  ), normalized AS MATERIALIZED (
    SELECT DISTINCT regexp_replace(rtrim(lower(btrim(raw_domain)),'.'),'^www[.]','') AS host,
           kind, origin, priority FROM catalog WHERE raw_domain IS NOT NULL
  )
  SELECT i.d AS domain,
    COALESCE(CASE WHEN m.host<>i.d AND m.kind NOT IN ('suppressed','held_rights')
                  THEN 'related_domain_hold' ELSE m.kind END,
      CASE WHEN i.d ~ '(^|[.])(weblocator[.]de|regional[.]de|jimdo[.]com|jimdoweb[.]com|kpage[.]de|comodul[.]de)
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
REVOKE ALL ON FUNCTION private.net_de_overture1_reconcile(text[]) FROM PUBLIC,anon,authenticated,service_role;

-- The staging function validates independently from the worker.
-- Preview is the default; caller must explicitly commit. At most 250 per
-- invocation. A shared cross-country identity remains a hold, never a merge.
-- No PUBLIC schema wrapper and no automated credential grants in this draft.
CREATE FUNCTION private.net_de_overture1_intake(p_items jsonb, p_commit boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $fn$
DECLARE
  v_n integer; v_valid integer; v_new integer; v_staged integer:=0;
  v_decisions jsonb; v_domains text[];
BEGIN
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR p_commit IS NULL THEN
    RAISE EXCEPTION 'DE intake: invalid input';
  END IF;
  v_n:=jsonb_array_length(p_items);
  IF v_n NOT BETWEEN 1 AND 250 OR pg_column_size(p_items)>512000 THEN
    RAISE EXCEPTION 'DE intake: invalid batch size';
  END IF;
  SELECT count(*),array_agg(x.domain) INTO v_valid,v_domains
  FROM jsonb_to_recordset(p_items) AS x(
    gers_id text,domain text,website text,category_hint text,
    source_dataset text,source_license text,source_release text,
    country_hint text,discovery_longitude numeric,discovery_latitude numeric,
    discovery_confidence numeric,status text)
  WHERE x.gers_id ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
    AND x.domain ~ '^[a-z0-9][a-z0-9.-]*[.][a-z]{2,24}$'
    AND length(x.domain)<=253 AND x.domain NOT LIKE '%..%' AND x.domain NOT LIKE 'www.%'
    AND x.domain !~ '(^|[.])(localhost|local|internal)([.]|$)'
    AND x.domain !~ '(^|[.])(facebook[.]com|instagram[.]com|linkedin[.]com|google[.]com|youtube[.]com|tiktok[.]com|wixsite[.]com|linktr[.]ee|wix[.]com|wordpress[.]com|blogspot[.]com)$'
    AND x.website='https://'||x.domain||'/'
    AND x.source_dataset ~ '^[a-zA-Z0-9_-]{2,60}$'
    AND x.source_license='CDLA-Permissive-2.0'
    AND x.source_release ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}[.][0-9]{1,4}$'
    AND split_part(x.source_release,'.',1)::date BETWEEN DATE '2026-11-18' AND (now() AT TIME ZONE 'UTC')::date
    AND x.country_hint='DE' AND x.status='research_only'
    AND x.category_hint IN ('metal_fabricator','sheet_metal_fabricator','metal_supplier',
       'steel_mill','steel_supplier','machine_shop','welding_service','metal_processing',
       'metalworking','keyword_industrial_hint')
    AND x.discovery_longitude BETWEEN 5.8 AND 15.1
    AND x.discovery_latitude BETWEEN 47.2 AND 55.1
    AND x.discovery_confidence BETWEEN 0.75 AND 1;
  IF v_valid<>v_n OR (SELECT count(DISTINCT d) FROM unnest(v_domains) d)<>v_n
     OR (SELECT count(DISTINCT lower(i->>'gers_id')) FROM jsonb_array_elements(p_items) i)<>v_n THEN
    RAISE EXCEPTION 'DE intake: invalid or duplicate source record';
  END IF;
  IF p_commit THEN
    -- Serialize this intake only. Other pipelines do not share this lock.
    -- First-party promotion must recheck all catalogs and opt-outs again.
    PERFORM pg_advisory_xact_lock(hashtextextended('net-de-overture1-intake',0));
  END IF;
  SELECT jsonb_agg(to_jsonb(d) ORDER BY d.domain),
         count(*) FILTER(WHERE d.disposition='net_new_domain')
    INTO v_decisions,v_new FROM private.net_de_overture1_reconcile(v_domains) d;
  IF p_commit THEN
    INSERT INTO private.net_de_overture_leads(
      canonical_domain,gers_id,dataset_release,source_dataset,source_license,
      category_hint,discovery_longitude,discovery_latitude,confidence)
    SELECT i->>'domain',(i->>'gers_id')::uuid,i->>'source_release',
      i->>'source_dataset',i->>'source_license',i->>'category_hint',
      (i->>'discovery_longitude')::numeric,(i->>'discovery_latitude')::numeric,
      (i->>'discovery_confidence')::numeric
    FROM jsonb_array_elements(p_items) i
    JOIN jsonb_to_recordset(v_decisions) d(domain text,disposition text)
      ON d.domain=i->>'domain' AND d.disposition='net_new_domain'
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_staged=ROW_COUNT;
  END IF;
  RETURN jsonb_build_object('contract','net-de-auto1-b-review-v1',
    'received',v_n,'eligible_for_private_queue',v_new,'new_private_leads',v_staged,
    'commit',p_commit,'published',0,'decisions',v_decisions);
END;
$fn$;
REVOKE ALL ON FUNCTION private.net_de_overture1_intake(jsonb,boolean)
  FROM PUBLIC,anon,authenticated,service_role;
COMMIT;

        THEN 'hosted_or_directory_hold' ELSE 'net_new_domain' END) AS disposition,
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
REVOKE ALL ON FUNCTION private.net_de_overture1_reconcile(text[]) FROM PUBLIC,anon,authenticated,service_role;

-- The staging function validates independently from the worker.
-- Preview is the default; caller must explicitly commit. At most 250 per
-- invocation. A shared cross-country identity remains a hold, never a merge.
-- No PUBLIC schema wrapper and no automated credential grants in this draft.
CREATE FUNCTION private.net_de_overture1_intake(p_items jsonb, p_commit boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $fn$
DECLARE
  v_n integer; v_valid integer; v_new integer; v_staged integer:=0;
  v_decisions jsonb; v_domains text[];
BEGIN
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR p_commit IS NULL THEN
    RAISE EXCEPTION 'DE intake: invalid input';
  END IF;
  v_n:=jsonb_array_length(p_items);
  IF v_n NOT BETWEEN 1 AND 250 OR pg_column_size(p_items)>512000 THEN
    RAISE EXCEPTION 'DE intake: invalid batch size';
  END IF;
  SELECT count(*),array_agg(x.domain) INTO v_valid,v_domains
  FROM jsonb_to_recordset(p_items) AS x(
    gers_id text,domain text,website text,category_hint text,
    source_dataset text,source_license text,source_release text,
    country_hint text,discovery_longitude numeric,discovery_latitude numeric,
    discovery_confidence numeric,status text)
  WHERE x.gers_id ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
    AND x.domain ~ '^[a-z0-9][a-z0-9.-]*[.][a-z]{2,24}$'
    AND length(x.domain)<=253 AND x.domain NOT LIKE '%..%' AND x.domain NOT LIKE 'www.%'
    AND x.domain !~ '(^|[.])(localhost|local|internal)([.]|$)'
    AND x.domain !~ '(^|[.])(facebook[.]com|instagram[.]com|linkedin[.]com|google[.]com|youtube[.]com|tiktok[.]com|wixsite[.]com|linktr[.]ee|wix[.]com|wordpress[.]com|blogspot[.]com)$'
    AND x.website='https://'||x.domain||'/'
    AND x.source_dataset ~ '^[a-zA-Z0-9_-]{2,60}$'
    AND x.source_license='CDLA-Permissive-2.0'
    AND x.source_release ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}[.][0-9]{1,4}$'
    AND split_part(x.source_release,'.',1)::date BETWEEN DATE '2026-11-18' AND (now() AT TIME ZONE 'UTC')::date
    AND x.country_hint='DE' AND x.status='research_only'
    AND x.category_hint IN ('metal_fabricator','sheet_metal_fabricator','metal_supplier',
       'steel_mill','steel_supplier','machine_shop','welding_service','metal_processing',
       'metalworking','keyword_industrial_hint')
    AND x.discovery_longitude BETWEEN 5.8 AND 15.1
    AND x.discovery_latitude BETWEEN 47.2 AND 55.1
    AND x.discovery_confidence BETWEEN 0.75 AND 1;
  IF v_valid<>v_n OR (SELECT count(DISTINCT d) FROM unnest(v_domains) d)<>v_n
     OR (SELECT count(DISTINCT lower(i->>'gers_id')) FROM jsonb_array_elements(p_items) i)<>v_n THEN
    RAISE EXCEPTION 'DE intake: invalid or duplicate source record';
  END IF;
  IF p_commit THEN
    -- Serialize this intake only. Other pipelines do not share this lock.
    -- First-party promotion must recheck all catalogs and opt-outs again.
    PERFORM pg_advisory_xact_lock(hashtextextended('net-de-overture1-intake',0));
  END IF;
  SELECT jsonb_agg(to_jsonb(d) ORDER BY d.domain),
         count(*) FILTER(WHERE d.disposition='net_new_domain')
    INTO v_decisions,v_new FROM private.net_de_overture1_reconcile(v_domains) d;
  IF p_commit THEN
    INSERT INTO private.net_de_overture_leads(
      canonical_domain,gers_id,dataset_release,source_dataset,source_license,
      category_hint,discovery_longitude,discovery_latitude,confidence)
    SELECT i->>'domain',(i->>'gers_id')::uuid,i->>'source_release',
      i->>'source_dataset',i->>'source_license',i->>'category_hint',
      (i->>'discovery_longitude')::numeric,(i->>'discovery_latitude')::numeric,
      (i->>'discovery_confidence')::numeric
    FROM jsonb_array_elements(p_items) i
    JOIN jsonb_to_recordset(v_decisions) d(domain text,disposition text)
      ON d.domain=i->>'domain' AND d.disposition='net_new_domain'
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_staged=ROW_COUNT;
  END IF;
  RETURN jsonb_build_object('contract','net-de-auto1-b-review-v1',
    'received',v_n,'eligible_for_private_queue',v_new,'new_private_leads',v_staged,
    'commit',p_commit,'published',0,'decisions',v_decisions);
END;
$fn$;
REVOKE ALL ON FUNCTION private.net_de_overture1_intake(jsonb,boolean)
  FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
