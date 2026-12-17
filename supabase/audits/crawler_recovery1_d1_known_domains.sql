-- CRAWLER-RECOVERY1: private six-registry snapshot for the Overture delta.
-- Save returned JSON object locally in protected storage, NEVER commit it.
-- All states and countries are included conservatively, including holds.
-- The worker's transactional dedup and source authorization remain mandatory.
SELECT jsonb_build_object('as_of',now(),'registries',jsonb_build_object(
  'companies', (SELECT coalesce(jsonb_agg(DISTINCT lower(btrim(website_domain))) FILTER (WHERE website_domain IS NOT NULL AND btrim(website_domain)<>''),'[]'::jsonb) FROM public.network_companies),
  'candidates', (SELECT coalesce(jsonb_agg(DISTINCT lower(btrim(canonical_domain))) FILTER (WHERE canonical_domain IS NOT NULL AND btrim(canonical_domain)<>''),'[]'::jsonb) FROM public.network_company_discovery_candidates),
  'research', (SELECT coalesce(jsonb_agg(DISTINCT lower(btrim(canonical_domain))) FILTER (WHERE canonical_domain IS NOT NULL AND btrim(canonical_domain)<>''),'[]'::jsonb) FROM private.network_web_research_seeds),
  'suppressed', (SELECT coalesce(jsonb_agg(DISTINCT lower(btrim(domain))) FILTER (WHERE domain IS NOT NULL AND btrim(domain)<>''),'[]'::jsonb) FROM public.network_netfast3_suppressed_domains),
  'seed1', (SELECT coalesce(jsonb_agg(DISTINCT lower(btrim(domain))) FILTER (WHERE domain IS NOT NULL AND btrim(domain)<>''),'[]'::jsonb) FROM private.net_it_seed1_domains),
  'provenance', (SELECT coalesce(jsonb_agg(DISTINCT lower(btrim(domain))) FILTER (WHERE domain IS NOT NULL AND btrim(domain)<>''),'[]'::jsonb) FROM private.net_it_overture_provenance)
)) AS snapshot;
