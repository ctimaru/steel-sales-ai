-- NET-RESEARCH2.A migration candidate. Generate the canonical migration filename
-- with the pinned Supabase CLI in isolated CI before integrating under migrations/.
-- Installation alone does not run research. The Italian queue is unchanged.
BEGIN;

CREATE OR REPLACE FUNCTION public.net_research2_queue(p_max integer DEFAULT 5)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $fn$
DECLARE
  v_room integer := greatest(1, least(coalesce(p_max, 5), 25));
  v_until timestamptz := clock_timestamp() + interval '30 minutes';
  v_items jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service research role required' USING ERRCODE = '42501';
  END IF;
  WITH picked AS (
    SELECT n.id, n.website_url,
           regexp_replace(lower(btrim(n.website_domain)), '^www\.', '') AS domain,
           coalesce(n.trading_name, n.legal_name) AS name, n.country_code
    FROM public.network_companies n
    LEFT JOIN private.network_company_research r ON r.company_id = n.id
    WHERE n.publication_status = 'published' AND n.archived_at IS NULL
      AND n.country_code ~ '^[A-Z]{2}$' AND n.country_code <> 'IT'
      AND n.website_url LIKE 'https://%'
      AND nullif(btrim(n.website_domain), '') IS NOT NULL
      AND (r.company_id IS NULL
           OR (r.status IN ('queued', 'failed') AND r.attempts < 3)
           OR (r.status IN ('published', 'no_content')
               AND r.researched_at < now() - interval '12 months'))
      AND (r.leased_until IS NULL OR r.leased_until <= clock_timestamp())
    ORDER BY (r.company_id IS NOT NULL AND r.status = 'published'),
             coalesce(r.attempts, 0), md5(n.id::text), n.id
    LIMIT v_room
    FOR UPDATE OF n SKIP LOCKED
  ), leased AS (
    INSERT INTO private.network_company_research AS target(company_id, leased_until)
    SELECT id, v_until FROM picked
    ON CONFLICT (company_id) DO UPDATE SET leased_until = excluded.leased_until
      WHERE target.leased_until IS NULL OR target.leased_until <= clock_timestamp()
    RETURNING company_id, leased_until
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'website_url', p.website_url, 'domain', p.domain,
           'name', p.name, 'country_code', p.country_code,
           'leased_until', l.leased_until) ORDER BY md5(p.id::text), p.id), '[]'::jsonb)
    INTO v_items
  FROM picked p JOIN leased l ON l.company_id = p.id;
  RETURN jsonb_build_object('contract', 'net-research2-queue-v1', 'items', v_items);
END
$fn$;
REVOKE ALL ON FUNCTION public.net_research2_queue(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.net_research2_queue(integer) TO service_role;

-- Server-side finalisation: lock company then research row (same order as claim).
-- Reuse the existing recorder's publication, constraints and provenance rules.
CREATE OR REPLACE FUNCTION public.net_research2_record(
  p_company_id uuid, p_leased_until timestamptz, p_country_code text,
  p_domain text, p_outcome text, p_profile jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $fn$
DECLARE
  v_country text;
  v_domain text;
  v_status text;
  v_summary text;
  v_lease timestamptz;
  v_profile jsonb := p_profile;
  v_result jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service research role required' USING ERRCODE = '42501';
  END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('researched','no_content','failed')
     OR jsonb_typeof(p_profile) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid international research result' USING ERRCODE = '22023';
  END IF;
  SELECT n.country_code, regexp_replace(lower(btrim(n.website_domain)), '^www\.', '')
    INTO v_country, v_domain FROM public.network_companies n
    WHERE n.id = p_company_id AND n.publication_status = 'published'
      AND n.archived_at IS NULL AND n.website_url LIKE 'https://%'
      AND n.country_code ~ '^[A-Z]{2}$' AND n.country_code <> 'IT'
    FOR UPDATE;
  IF NOT FOUND OR v_country IS DISTINCT FROM p_country_code
     OR v_domain IS NULL OR v_domain = '' OR v_domain IS DISTINCT FROM p_domain THEN
    RAISE EXCEPTION 'International company identity changed' USING ERRCODE = '22023';
  END IF;
  SELECT status, summary, leased_until INTO v_status, v_summary, v_lease
    FROM private.network_company_research WHERE company_id = p_company_id FOR UPDATE;
  IF NOT FOUND OR p_leased_until IS NULL OR v_lease IS DISTINCT FROM p_leased_until
     OR v_lease <= clock_timestamp() THEN
    RAISE EXCEPTION 'Missing, expired or superseded research lease' USING ERRCODE = '22023';
  END IF;
  IF p_outcome = 'researched' THEN
    IF jsonb_typeof(p_profile->'source_urls') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Official HTTPS sources required' USING ERRCODE = '22023';
    END IF;
    IF jsonb_array_length(p_profile->'source_urls') NOT BETWEEN 1 AND 12 OR EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(p_profile->'source_urls') AS t(u)
      -- Match the protected fetcher's canonical HTTPS URLs (ports 80/443 only).
      WHERE u IS NULL OR u !~ '^https://[A-Za-z0-9.-]+(:(80|443))?(/|$)'
        OR private.net_vat1_host(u) IS NULL
        OR (private.net_vat1_host(u) <> v_domain
            AND private.net_vat1_host(u) NOT LIKE '%.' || v_domain)
    ) THEN
      RAISE EXCEPTION 'Research sources must be on the official HTTPS domain' USING ERRCODE = '22023';
    END IF;
    -- The current display uses euro bands. No foreign amounts are accepted.
    v_profile := v_profile - 'revenue_band' - 'revenue_year' - 'revenue';
    IF jsonb_typeof(v_profile->'facts') = 'object' THEN
      v_profile := jsonb_set(v_profile, '{facts}', (v_profile->'facts') - 'revenue');
    END IF;
    IF coalesce(v_profile->>'summary', '') ~* '[0-9€£$]|(^|[^[:alnum:]_])(eur|ron|lei|usd|gbp|chf|pln|huf|euro|milion[[:alpha:]]*|miliard[[:alpha:]]*|fatturat[[:alpha:]]*|ricavi)([^[:alnum:]_]|$)' THEN
      RAISE EXCEPTION 'International summary contains unsupported numerical or financial claims' USING ERRCODE = '22023';
    END IF;
    -- A refresh must not erase a previously valid description when only labels
    -- are recoverable. The old recorder retains published data on no_content.
    IF v_status = 'published' AND nullif(btrim(v_summary), '') IS NOT NULL
       AND nullif(btrim(v_profile->>'summary'), '') IS NULL THEN
      p_outcome := 'no_content';
      v_profile := jsonb_build_object('error', 'refresh_missing_summary');
    END IF;
  END IF;
  v_result := public.net_research1_record(p_company_id, p_outcome, v_profile, true);
  RETURN jsonb_build_object('contract', 'net-research2-record-v1', 'status', v_result->>'status');
END
$fn$;
REVOKE ALL ON FUNCTION public.net_research2_record(uuid,timestamptz,text,text,text,jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.net_research2_record(uuid,timestamptz,text,text,text,jsonb)
  TO service_role;

COMMIT;
