-- EU-ENGINE1.C1: private, disabled-by-default discovery inbox.
-- No public RPC, cron, company publication, lease consumer or adapter cutover.
-- Depends on the reviewed DE cross-catalog reconciler. Missing dependency
-- must fail closed at intake; no permission expansion to national catalogs.
CREATE TABLE private.net_eu_engine1_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  intake_enabled boolean NOT NULL DEFAULT false,
  expires_at timestamptz,
  daily_candidate_cap integer NOT NULL DEFAULT 0 CHECK (daily_candidate_cap BETWEEN 0 AND 5000),
  CHECK (NOT intake_enabled OR (expires_at IS NOT NULL AND daily_candidate_cap > 0))
);
INSERT INTO private.net_eu_engine1_policy DEFAULT VALUES;

-- Each checkpoint is an entire ranked window across its tiles. Store only
-- sanitized source pointers; the sorted manifest is immutable replay evidence.
CREATE TABLE private.net_eu_engine1_windows (
  provider text NOT NULL CHECK (provider = 'overture'),
  contract text NOT NULL CHECK (contract = 'net-eu-discovery-plan-v1'),
  release text NOT NULL,
  country text NOT NULL CHECK (country IN ('RO','DE')),
  page integer NOT NULL CHECK (page >= 0 AND (country='RO' AND page<4 OR country='DE' AND page<8)),
  observed_count integer NOT NULL CHECK (observed_count >= 0),
  valid_count integer NOT NULL CHECK (valid_count BETWEEN 0 AND observed_count),
  held_source_pairs integer NOT NULL CHECK (held_source_pairs BETWEEN 0 AND valid_count),
  candidate_count integer NOT NULL CHECK (candidate_count BETWEEN 0 AND valid_count),
  manifest jsonb NOT NULL CHECK (jsonb_typeof(manifest)='array' AND jsonb_array_length(manifest)=candidate_count),
  committed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(provider,contract,release,country,page)
);
CREATE INDEX net_eu_engine1_windows_committed_idx ON private.net_eu_engine1_windows(committed_at);

-- Domain/GERS is a pointer relation, not a legal entity. Keep conflicting
-- relations, including cross-country ones, instead of merging companies.
CREATE TABLE private.net_eu_engine1_queue (
  country text NOT NULL CHECK(country IN ('RO','DE')),
  domain text NOT NULL,
  gers_id uuid NOT NULL,
  first_release text NOT NULL,
  first_page integer NOT NULL,
  state text NOT NULL CHECK (state IN ('awaiting_adapter','held')),
  disposition text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(country,domain,gers_id)
);
CREATE INDEX net_eu_engine1_queue_domain_idx ON private.net_eu_engine1_queue(domain);
CREATE INDEX net_eu_engine1_queue_gers_idx ON private.net_eu_engine1_queue(gers_id);
CREATE INDEX net_eu_engine1_queue_state_idx ON private.net_eu_engine1_queue(country,state,created_at);

ALTER TABLE private.net_eu_engine1_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_eu_engine1_policy,private.net_eu_engine1_windows,
  private.net_eu_engine1_queue FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.net_eu_engine1_stage_window(p_report jsonb,p_commit boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $fn$
DECLARE
  v_country text; v_release text; v_page integer; v_observed integer;
  v_valid integer; v_held integer; v_count integer; v_max integer;
  v_manifest jsonb; v_old private.net_eu_engine1_windows%ROWTYPE;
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
    AND p_report->>'contract'='net-eu-overture-audit-v1'
    AND p_report->'staged'='0'::jsonb AND p_report->'published'='0'::jsonb
    AND p_report->'first_party_required'='true'::jsonb
    AND p_report->'cross_catalog_dedup_required'='true'::jsonb
    AND jsonb_typeof(p_report->'candidates')='array',false) THEN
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
    AND v_count=(p_report->>'eligible_unique_pointers')::integer
    AND v_count=(p_report->>'returned_candidates')::integer,false) THEN
    RAISE EXCEPTION 'EU intake: truncated or invalid complete window';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_report->'candidates') LOOP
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
      AND substring(v_domain FROM '[.]([a-z]+)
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
        (v_item->>'source_primary_taxonomy') ~ '^[a-z0-9_]{1,120}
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
  SELECT coalesce(jsonb_agg(value ORDER BY value->>'domain',value->>'gers_id'),'[]'::jsonb)
    INTO v_manifest FROM jsonb_array_elements(p_report->'candidates');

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
    IF v_old.manifest IS DISTINCT FROM v_manifest OR v_old.observed_count<>v_observed
      OR v_old.valid_count<>v_valid OR v_old.held_source_pairs<>v_held THEN
      RAISE EXCEPTION 'EU intake: conflicting checkpoint replay';
    END IF;
    RETURN jsonb_build_object('replayed',true,'new_queue_rows',0,'published',0);
  END IF;
  SELECT coalesce(sum(candidate_count),0) INTO v_used FROM private.net_eu_engine1_windows
    WHERE committed_at >= (date_trunc('day',v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC');
  IF v_used+v_count>v_policy.daily_candidate_cap THEN
    RAISE EXCEPTION 'EU intake: daily candidate budget exceeded';
  END IF;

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
    IF v_disposition<>'net_new_domain' THEN
      UPDATE private.net_eu_engine1_queue SET state='held',disposition=v_disposition
        WHERE country=v_country AND domain=v_domain AND gers_id=v_gers AND state<>'held';
    END IF;
  END LOOP;
  -- Preserve all identities, hold both sides of any new ambiguous relation.
  -- Include parent/subdomain conflicts even across reconciliation chunks.
  WITH incoming AS MATERIALIZED (
    SELECT v_country AS country,value->>'domain' AS domain,
      (value->>'gers_id')::uuid AS gers_id FROM jsonb_array_elements(v_manifest)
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
    observed_count,valid_count,held_source_pairs,candidate_count,manifest,committed_at)
    VALUES('overture','net-eu-discovery-plan-v1',v_release,v_country,v_page,
      v_observed,v_valid,v_held,v_count,v_manifest,v_now);
  SELECT count(*) INTO v_hold FROM private.net_eu_engine1_queue q
    JOIN jsonb_array_elements(v_manifest) m ON q.country=v_country
      AND q.domain=m->>'domain' AND q.gers_id=(m->>'gers_id')::uuid
    WHERE q.state='held';
  RETURN jsonb_build_object('replayed',false,'new_queue_rows',v_inserted,
    'window_candidates',v_count,'held',v_hold,'published',0);
END;
$fn$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_stage_window(jsonb,boolean)
  FROM PUBLIC,anon,authenticated,service_role;
) IN ('ro','com','eu','net','org','de','it','fr','co','info','biz','global','group','industry')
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
        (v_item->>'source_primary_taxonomy') ~ '^[a-z0-9_]{1,120}$')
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
  SELECT coalesce(jsonb_agg(value ORDER BY value->>'domain',value->>'gers_id'),'[]'::jsonb)
    INTO v_manifest FROM jsonb_array_elements(p_report->'candidates');

  -- A singleton row lock serializes cap accounting and cross-window intake.
  -- This is not a shared national-worker lock; adapters must revalidate at handoff.
  SELECT * INTO STRICT v_policy FROM private.net_eu_engine1_policy WHERE singleton FOR UPDATE;
  IF NOT v_policy.intake_enabled OR v_policy.expires_at IS NULL
      OR v_policy.expires_at<=clock_timestamp() THEN
    RAISE EXCEPTION 'EU intake: disabled or expired';
  END IF;
  SELECT * INTO v_old FROM private.net_eu_engine1_windows
    WHERE provider='overture' AND contract='net-eu-discovery-plan-v1'
      AND release=v_release AND country=v_country AND page=v_page;
  IF FOUND THEN
    IF v_old.manifest IS DISTINCT FROM v_manifest OR v_old.observed_count<>v_observed
      OR v_old.valid_count<>v_valid OR v_old.held_source_pairs<>v_held THEN
      RAISE EXCEPTION 'EU intake: conflicting checkpoint replay';
    END IF;
    RETURN jsonb_build_object('replayed',true,'new_queue_rows',0,'published',0);
  END IF;
  SELECT coalesce(sum(candidate_count),0) INTO v_used FROM private.net_eu_engine1_windows
    WHERE committed_at >= date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  IF v_used+v_count>v_policy.daily_candidate_cap THEN
    RAISE EXCEPTION 'EU intake: daily candidate budget exceeded';
  END IF;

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
    IF EXISTS (SELECT 1 FROM private.net_it_overture_provenance WHERE overture_gers_id::text=v_gers::text)
       OR EXISTS (SELECT 1 FROM private.net_ro_overture_leads WHERE gers_id::text=v_gers::text)
       OR EXISTS (SELECT 1 FROM private.net_de_overture_leads WHERE gers_id::text=v_gers::text) THEN
      v_disposition:='national_gers_hold';
    END IF;
    INSERT INTO private.net_eu_engine1_queue(country,domain,gers_id,first_release,first_page,state,disposition)
      VALUES(v_country,v_domain,v_gers,v_release,v_page,
        CASE WHEN v_disposition='net_new_domain' THEN 'awaiting_adapter' ELSE 'held' END,v_disposition)
      ON CONFLICT(country,domain,gers_id) DO NOTHING;
    GET DIAGNOSTICS v_step=ROW_COUNT;
    v_inserted:=v_inserted+v_step;
    IF v_disposition<>'net_new_domain' THEN
      UPDATE private.net_eu_engine1_queue SET state='held',disposition=v_disposition
        WHERE country=v_country AND domain=v_domain AND gers_id=v_gers AND state<>'held';
    END IF;
  END LOOP;
  -- Preserve all identities, hold both sides of any new ambiguous relation.
  -- Include parent/subdomain conflicts even across reconciliation chunks.
  UPDATE private.net_eu_engine1_queue q SET state='held',disposition='eu_identity_conflict'
    WHERE q.state='awaiting_adapter' AND EXISTS (
      SELECT 1 FROM private.net_eu_engine1_queue other
      WHERE (other.country,other.domain,other.gers_id)<>(q.country,q.domain,q.gers_id)
        AND (other.gers_id=q.gers_id OR other.domain=q.domain
          OR right(other.domain,length(q.domain)+1)='.'||q.domain
          OR right(q.domain,length(other.domain)+1)='.'||other.domain));
  INSERT INTO private.net_eu_engine1_windows(provider,contract,release,country,page,
    observed_count,valid_count,held_source_pairs,candidate_count,manifest)
    VALUES('overture','net-eu-discovery-plan-v1',v_release,v_country,v_page,
      v_observed,v_valid,v_held,v_count,v_manifest);
  SELECT count(*) INTO v_hold FROM private.net_eu_engine1_queue q
    JOIN jsonb_array_elements(v_manifest) m ON q.country=v_country
      AND q.domain=m->>'domain' AND q.gers_id=(m->>'gers_id')::uuid
    WHERE q.state='held';
  RETURN jsonb_build_object('replayed',false,'new_queue_rows',v_inserted,
    'window_candidates',v_count,'held',v_hold,'published',0);
END;
$fn$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_stage_window(jsonb,boolean)
  FROM PUBLIC,anon,authenticated,service_role;
))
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
  SELECT coalesce(jsonb_agg(value ORDER BY value->>'domain',value->>'gers_id'),'[]'::jsonb)
    INTO v_manifest FROM jsonb_array_elements(p_report->'candidates');

  -- A singleton row lock serializes cap accounting and cross-window intake.
  -- This is not a shared national-worker lock; adapters must revalidate at handoff.
  SELECT * INTO STRICT v_policy FROM private.net_eu_engine1_policy WHERE singleton FOR UPDATE;
  IF NOT v_policy.intake_enabled OR v_policy.expires_at IS NULL
      OR v_policy.expires_at<=clock_timestamp() THEN
    RAISE EXCEPTION 'EU intake: disabled or expired';
  END IF;
  SELECT * INTO v_old FROM private.net_eu_engine1_windows
    WHERE provider='overture' AND contract='net-eu-discovery-plan-v1'
      AND release=v_release AND country=v_country AND page=v_page;
  IF FOUND THEN
    IF v_old.manifest IS DISTINCT FROM v_manifest OR v_old.observed_count<>v_observed
      OR v_old.valid_count<>v_valid OR v_old.held_source_pairs<>v_held THEN
      RAISE EXCEPTION 'EU intake: conflicting checkpoint replay';
    END IF;
    RETURN jsonb_build_object('replayed',true,'new_queue_rows',0,'published',0);
  END IF;
  SELECT coalesce(sum(candidate_count),0) INTO v_used FROM private.net_eu_engine1_windows
    WHERE committed_at >= date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  IF v_used+v_count>v_policy.daily_candidate_cap THEN
    RAISE EXCEPTION 'EU intake: daily candidate budget exceeded';
  END IF;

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
    IF EXISTS (SELECT 1 FROM private.net_it_overture_provenance WHERE overture_gers_id::text=v_gers::text)
       OR EXISTS (SELECT 1 FROM private.net_ro_overture_leads WHERE gers_id::text=v_gers::text)
       OR EXISTS (SELECT 1 FROM private.net_de_overture_leads WHERE gers_id::text=v_gers::text) THEN
      v_disposition:='national_gers_hold';
    END IF;
    INSERT INTO private.net_eu_engine1_queue(country,domain,gers_id,first_release,first_page,state,disposition)
      VALUES(v_country,v_domain,v_gers,v_release,v_page,
        CASE WHEN v_disposition='net_new_domain' THEN 'awaiting_adapter' ELSE 'held' END,v_disposition)
      ON CONFLICT(country,domain,gers_id) DO NOTHING;
    GET DIAGNOSTICS v_step=ROW_COUNT;
    v_inserted:=v_inserted+v_step;
    IF v_disposition<>'net_new_domain' THEN
      UPDATE private.net_eu_engine1_queue SET state='held',disposition=v_disposition
        WHERE country=v_country AND domain=v_domain AND gers_id=v_gers AND state<>'held';
    END IF;
  END LOOP;
  -- Preserve all identities, hold both sides of any new ambiguous relation.
  -- Include parent/subdomain conflicts even across reconciliation chunks.
  UPDATE private.net_eu_engine1_queue q SET state='held',disposition='eu_identity_conflict'
    WHERE q.state='awaiting_adapter' AND EXISTS (
      SELECT 1 FROM private.net_eu_engine1_queue other
      WHERE (other.country,other.domain,other.gers_id)<>(q.country,q.domain,q.gers_id)
        AND (other.gers_id=q.gers_id OR other.domain=q.domain
          OR right(other.domain,length(q.domain)+1)='.'||q.domain
          OR right(q.domain,length(other.domain)+1)='.'||other.domain));
  INSERT INTO private.net_eu_engine1_windows(provider,contract,release,country,page,
    observed_count,valid_count,held_source_pairs,candidate_count,manifest)
    VALUES('overture','net-eu-discovery-plan-v1',v_release,v_country,v_page,
      v_observed,v_valid,v_held,v_count,v_manifest);
  SELECT count(*) INTO v_hold FROM private.net_eu_engine1_queue q
    JOIN jsonb_array_elements(v_manifest) m ON q.country=v_country
      AND q.domain=m->>'domain' AND q.gers_id=(m->>'gers_id')::uuid
    WHERE q.state='held';
  RETURN jsonb_build_object('replayed',false,'new_queue_rows',v_inserted,
    'window_candidates',v_count,'held',v_hold,'published',0);
END;
$fn$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_stage_window(jsonb,boolean)
  FROM PUBLIC,anon,authenticated,service_role;
) IN ('ro','com','eu','net','org','de','it','fr','co','info','biz','global','group','industry')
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
        (v_item->>'source_primary_taxonomy') ~ '^[a-z0-9_]{1,120}$')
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
  SELECT coalesce(jsonb_agg(value ORDER BY value->>'domain',value->>'gers_id'),'[]'::jsonb)
    INTO v_manifest FROM jsonb_array_elements(p_report->'candidates');

  -- A singleton row lock serializes cap accounting and cross-window intake.
  -- This is not a shared national-worker lock; adapters must revalidate at handoff.
  SELECT * INTO STRICT v_policy FROM private.net_eu_engine1_policy WHERE singleton FOR UPDATE;
  IF NOT v_policy.intake_enabled OR v_policy.expires_at IS NULL
      OR v_policy.expires_at<=clock_timestamp() THEN
    RAISE EXCEPTION 'EU intake: disabled or expired';
  END IF;
  SELECT * INTO v_old FROM private.net_eu_engine1_windows
    WHERE provider='overture' AND contract='net-eu-discovery-plan-v1'
      AND release=v_release AND country=v_country AND page=v_page;
  IF FOUND THEN
    IF v_old.manifest IS DISTINCT FROM v_manifest OR v_old.observed_count<>v_observed
      OR v_old.valid_count<>v_valid OR v_old.held_source_pairs<>v_held THEN
      RAISE EXCEPTION 'EU intake: conflicting checkpoint replay';
    END IF;
    RETURN jsonb_build_object('replayed',true,'new_queue_rows',0,'published',0);
  END IF;
  SELECT coalesce(sum(candidate_count),0) INTO v_used FROM private.net_eu_engine1_windows
    WHERE committed_at >= date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  IF v_used+v_count>v_policy.daily_candidate_cap THEN
    RAISE EXCEPTION 'EU intake: daily candidate budget exceeded';
  END IF;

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
    IF EXISTS (SELECT 1 FROM private.net_it_overture_provenance WHERE overture_gers_id::text=v_gers::text)
       OR EXISTS (SELECT 1 FROM private.net_ro_overture_leads WHERE gers_id::text=v_gers::text)
       OR EXISTS (SELECT 1 FROM private.net_de_overture_leads WHERE gers_id::text=v_gers::text) THEN
      v_disposition:='national_gers_hold';
    END IF;
    INSERT INTO private.net_eu_engine1_queue(country,domain,gers_id,first_release,first_page,state,disposition)
      VALUES(v_country,v_domain,v_gers,v_release,v_page,
        CASE WHEN v_disposition='net_new_domain' THEN 'awaiting_adapter' ELSE 'held' END,v_disposition)
      ON CONFLICT(country,domain,gers_id) DO NOTHING;
    GET DIAGNOSTICS v_step=ROW_COUNT;
    v_inserted:=v_inserted+v_step;
    IF v_disposition<>'net_new_domain' THEN
      UPDATE private.net_eu_engine1_queue SET state='held',disposition=v_disposition
        WHERE country=v_country AND domain=v_domain AND gers_id=v_gers AND state<>'held';
    END IF;
  END LOOP;
  -- Preserve all identities, hold both sides of any new ambiguous relation.
  -- Include parent/subdomain conflicts even across reconciliation chunks.
  UPDATE private.net_eu_engine1_queue q SET state='held',disposition='eu_identity_conflict'
    WHERE q.state='awaiting_adapter' AND EXISTS (
      SELECT 1 FROM private.net_eu_engine1_queue other
      WHERE (other.country,other.domain,other.gers_id)<>(q.country,q.domain,q.gers_id)
        AND (other.gers_id=q.gers_id OR other.domain=q.domain
          OR right(other.domain,length(q.domain)+1)='.'||q.domain
          OR right(q.domain,length(other.domain)+1)='.'||other.domain));
  INSERT INTO private.net_eu_engine1_windows(provider,contract,release,country,page,
    observed_count,valid_count,held_source_pairs,candidate_count,manifest)
    VALUES('overture','net-eu-discovery-plan-v1',v_release,v_country,v_page,
      v_observed,v_valid,v_held,v_count,v_manifest);
  SELECT count(*) INTO v_hold FROM private.net_eu_engine1_queue q
    JOIN jsonb_array_elements(v_manifest) m ON q.country=v_country
      AND q.domain=m->>'domain' AND q.gers_id=(m->>'gers_id')::uuid
    WHERE q.state='held';
  RETURN jsonb_build_object('replayed',false,'new_queue_rows',v_inserted,
    'window_candidates',v_count,'held',v_hold,'published',0);
END;
$fn$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_stage_window(jsonb,boolean)
  FROM PUBLIC,anon,authenticated,service_role;
