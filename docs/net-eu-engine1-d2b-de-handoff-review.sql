-- EU-ENGINE1.D2.B.1: actual DE-only atomic native handoff, default-off.
-- Preserve the existing national intake and claim/record RPC contracts.
-- EU lock first, then existing DE advisory lock. No public grants or scheduler.
-- RO remains preparation-only pending its separate service-role boundary and
-- publication hold contract. No production activation is implied.

CREATE TABLE private.net_eu_engine1_de_handoff_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL DEFAULT now(),
  daily_cap integer NOT NULL DEFAULT 6 CHECK(daily_cap BETWEEN 1 AND 5000),
  backlog_cap integer NOT NULL DEFAULT 250 CHECK(backlog_cap BETWEEN 1 AND 10000)
);
INSERT INTO private.net_eu_engine1_de_handoff_policy(singleton) VALUES(true);
CREATE TABLE private.net_eu_engine1_de_handoffs (
  token uuid PRIMARY KEY REFERENCES private.net_eu_engine1_route_attempts(token),
  country text NOT NULL DEFAULT 'DE' CHECK(country='DE'),
  domain text NOT NULL UNIQUE REFERENCES private.net_de_overture_leads(canonical_domain),
  gers_id uuid NOT NULL UNIQUE,
  handed_off_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(country,domain,gers_id)
    REFERENCES private.net_eu_engine1_adapter_evidence(country,domain,gers_id)
);
CREATE INDEX net_eu_engine1_de_handoffs_at_idx ON private.net_eu_engine1_de_handoffs(handed_off_at);
ALTER TABLE private.net_eu_engine1_de_handoff_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_de_handoffs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_eu_engine1_de_handoff_policy,private.net_eu_engine1_de_handoffs
 FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE private.net_eu_engine1_route_jobs DROP CONSTRAINT net_eu_engine1_route_jobs_state_check;
ALTER TABLE private.net_eu_engine1_route_jobs ADD CONSTRAINT net_eu_engine1_route_jobs_state_check
 CHECK(state IN ('leased','retry','held','exhausted','handed_off'));
ALTER TABLE private.net_eu_engine1_route_attempts DROP CONSTRAINT net_eu_engine1_route_attempts_outcome_check;
ALTER TABLE private.net_eu_engine1_route_attempts ADD CONSTRAINT net_eu_engine1_route_attempts_outcome_check
 CHECK(outcome IN ('claimed','lease_expired','retry','held','handed_off'));

-- Existing national leads are unaffected. For EU-origin leads, the durable
-- receipt, original identity and still-prepared evidence must all agree.
-- Native claims and records run under the same EU->DE lock order.
CREATE FUNCTION private.net_eu_engine1_de_handoff_allowed(p_domain text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$
 SELECT NOT EXISTS (
   SELECT 1 FROM private.net_eu_engine1_de_handoffs h
   WHERE h.domain=p_domain AND NOT EXISTS (
     SELECT 1 FROM private.net_eu_engine1_queue q
       JOIN private.net_eu_engine1_adapter_evidence e USING(country,domain,gers_id)
       JOIN private.net_de_overture_leads l ON l.canonical_domain=q.domain AND l.gers_id=q.gers_id
     WHERE (q.country,q.domain,q.gers_id)=(h.country,h.domain,h.gers_id)
       AND q.state='awaiting_adapter' AND e.state='prepared'
       AND (e.source_release,e.source_page)=(q.first_release,q.first_page)
       AND NOT EXISTS(SELECT 1 FROM private.net_it_overture_provenance WHERE overture_gers_id::text=h.gers_id::text)
       AND NOT EXISTS(SELECT 1 FROM private.net_ro_overture_leads WHERE gers_id::text=h.gers_id::text)
   )
 )
$$;

CREATE FUNCTION private.net_eu_engine1_handoff_de(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE
 v_now timestamptz;
 policy private.net_eu_engine1_de_handoff_policy%ROWTYPE;
 native_policy private.net_de_cycle_policy%ROWTYPE;
 receipt private.net_eu_engine1_de_handoffs%ROWTYPE;
 job private.net_eu_engine1_route_jobs%ROWTYPE;
 prepared jsonb; payload jsonb; result jsonb;
 used bigint; backlog bigint;
BEGIN
 IF p_token IS NULL THEN RAISE EXCEPTION 'D2B: token required'; END IF;
 PERFORM private.net_eu_engine1_route_lock();
 PERFORM pg_advisory_xact_lock(hashtextextended('net-de-overture1-intake',0));
 SELECT * INTO receipt FROM private.net_eu_engine1_de_handoffs WHERE token=p_token;
 IF FOUND THEN
   RETURN jsonb_build_object('status','already_handed_off','country','DE','national_writes',0,'published',0);
 END IF;
 SELECT * INTO job FROM private.net_eu_engine1_route_jobs WHERE token=p_token;
 IF NOT FOUND OR job.country<>'DE' OR job.state<>'leased' THEN
   RAISE EXCEPTION 'D2B: invalid DE reservation';
 END IF;
 v_now:=clock_timestamp();
 SELECT * INTO STRICT policy FROM private.net_eu_engine1_de_handoff_policy WHERE singleton FOR UPDATE;
 SELECT * INTO STRICT native_policy FROM private.net_de_cycle_policy WHERE singleton FOR UPDATE;
 IF NOT policy.enabled OR policy.expires_at<=v_now OR NOT native_policy.enabled
   OR native_policy.authorized_until IS NULL OR native_policy.authorized_until<=v_now THEN
   RAISE EXCEPTION 'D2B: handoff or native policy disabled or expired';
 END IF;
 SELECT count(*) INTO used FROM private.net_eu_engine1_de_handoffs
   WHERE handed_off_at >= date_trunc('day',v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 IF used>=least(policy.daily_cap,native_policy.daily_cap) THEN
   RETURN jsonb_build_object('status','handoff_daily_cap','national_writes',0,'published',0);
 END IF;
 SELECT count(*) INTO backlog FROM private.net_de_overture_leads l
   LEFT JOIN private.net_de_review_jobs j ON j.domain=l.canonical_domain
   WHERE j.domain IS NULL OR j.state IN ('pending','retry','leased');
 IF backlog>=policy.backlog_cap THEN
   RETURN jsonb_build_object('status','handoff_backlog_cap','national_writes',0,'published',0);
 END IF;
 -- D2A rechecks EU lease, policy, evidence, cross-catalog and opt-outs.
 -- It is called only under both locks; no external request is authorized.
 prepared:=private.net_eu_engine1_prepare_handoff(p_token);
 IF prepared->>'status'='held' THEN RETURN prepared; END IF;
 IF prepared->>'status' IS DISTINCT FROM 'prepared_only' OR prepared->>'country' IS DISTINCT FROM 'DE' THEN
   RAISE EXCEPTION 'D2B: unprepared DE reservation';
 END IF;
 payload:=prepared->'native_payload';
 IF payload->>'domain' IS DISTINCT FROM job.domain OR payload->>'gers_id' IS DISTINCT FROM job.gers_id::text THEN
   RAISE EXCEPTION 'D2B: identity mismatch';
 END IF;
 result:=private.net_de_overture1_intake(jsonb_build_array(payload),true);
 IF result->>'contract' IS DISTINCT FROM 'net-de-auto1-b-review-v1'
   OR result->'new_private_leads' IS DISTINCT FROM '1'::jsonb
   OR result->'published' IS DISTINCT FROM '0'::jsonb
   OR NOT EXISTS(SELECT 1 FROM private.net_de_overture_leads l
     WHERE l.canonical_domain=job.domain AND l.gers_id=job.gers_id) THEN
   RAISE EXCEPTION 'D2B: native intake did not create exact lead';
 END IF;
 IF clock_timestamp()>=least(job.lease_expires_at,policy.expires_at,native_policy.authorized_until) THEN
   RAISE EXCEPTION 'D2B: lease or authorization expired during intake';
 END IF;
 INSERT INTO private.net_eu_engine1_de_handoffs(token,domain,gers_id,handed_off_at)
   VALUES(p_token,job.domain,job.gers_id,v_now);
 UPDATE private.net_eu_engine1_route_jobs SET state='handed_off',token=NULL,lease_expires_at=NULL
   WHERE token=p_token AND state='leased';
 IF NOT FOUND THEN RAISE EXCEPTION 'D2B: reservation settlement failed'; END IF;
 UPDATE private.net_eu_engine1_route_attempts SET outcome='handed_off',finished_at=v_now
   WHERE token=p_token AND outcome='claimed';
 IF NOT FOUND THEN RAISE EXCEPTION 'D2B: attempt settlement failed'; END IF;
 RETURN jsonb_build_object('status','handed_off','country','DE','national_writes',1,'published',0);
END;
$$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_de_handoff_allowed(text),private.net_eu_engine1_handoff_de(uuid)
 FROM PUBLIC,anon,authenticated,service_role;

-- Native definitions from the merged 20261202142311 cycle, with exactly
-- two changes each: acquire the shared EU lock before the existing DE lock,
-- and revalidate the receipt at the native claim and record gates.
CREATE OR REPLACE FUNCTION private.net_de_cycle_claim(p_limit integer DEFAULT 6)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE
  cfg private.net_de_cycle_policy%ROWTYPE;
  v_now timestamptz:=clock_timestamp();
  v_used integer; v_limit integer; v_domains text[]; v_items jsonb:='[]'::jsonb;
  rec record; token uuid;
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'DE cycle: invalid limit';
  END IF;
  PERFORM private.net_eu_engine1_route_lock();
  PERFORM pg_advisory_xact_lock(hashtextextended('net-de-overture1-intake',0));
  v_now:=clock_timestamp();
  SELECT * INTO STRICT cfg FROM private.net_de_cycle_policy WHERE singleton;
  IF NOT cfg.enabled OR cfg.authorized_until<=v_now THEN
    RETURN jsonb_build_object('contract','net-de-cycle-v1','status','disabled',
      'claimed',0,'items',v_items,'published',0);
  END IF;

  -- Recover interrupted work without allowing infinite retries.
  WITH expired AS (
    SELECT domain,lease_token FROM private.net_de_review_jobs
    WHERE state='leased' AND lease_expires_at<=v_now
    FOR UPDATE
  ), recovered AS (
    UPDATE private.net_de_review_jobs j
    SET state=CASE WHEN attempts>=4 THEN 'exhausted' ELSE 'retry' END,
      due_at=v_now+private.net_de_cycle_backoff(attempts),lease_token=NULL,lease_expires_at=NULL
    FROM expired e WHERE j.domain=e.domain RETURNING e.lease_token
  )
  UPDATE private.net_de_review_attempts a SET outcome='lease_expired',finished_at=v_now
    FROM recovered r WHERE a.token=r.lease_token AND a.outcome='claimed';

  SELECT count(*) INTO v_used FROM private.net_de_review_attempts
    WHERE claimed_at >= date_trunc('day',v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_limit:=least(p_limit,cfg.batch_cap,greatest(0,cfg.daily_cap-v_used));
  IF v_limit=0 THEN
    RETURN jsonb_build_object('contract','net-de-cycle-v1','status','daily_cap',
      'claimed',0,'items',v_items,'published',0);
  END IF;

  -- A bounded materialization of new discovery leads. No inferred role.
  INSERT INTO private.net_de_review_jobs(domain)
    SELECT l.canonical_domain FROM private.net_de_overture_leads l
    WHERE NOT EXISTS (SELECT 1 FROM private.net_de_review_jobs j WHERE j.domain=l.canonical_domain)
    ORDER BY l.first_seen_at,l.canonical_domain LIMIT 250 ON CONFLICT DO NOTHING;
  SELECT array_agg(d.domain) INTO v_domains FROM (
    SELECT j.domain FROM private.net_de_review_jobs j
    WHERE j.state IN ('pending','retry') AND j.attempts<4 AND j.due_at<=v_now
    ORDER BY j.due_at,j.domain LIMIT 250
  ) d;
  IF v_domains IS NOT NULL THEN
    -- Recheck every cross-catalog/rights/suppression decision at claim time.
    -- The only eligible disposition is an exact DE private queue entry.
    FOR rec IN SELECT j.domain,d.disposition FROM private.net_de_overture1_reconcile(v_domains) d
        JOIN private.net_de_review_jobs j ON j.domain=d.domain
        ORDER BY j.due_at,j.domain LOOP
      IF rec.disposition<>'already_in_de_queue' OR NOT private.net_eu_engine1_de_handoff_allowed(rec.domain) THEN
        UPDATE private.net_de_review_jobs SET state='held',last_finding=NULL WHERE domain=rec.domain;
      ELSIF jsonb_array_length(v_items)<v_limit THEN
        token:=gen_random_uuid();
        UPDATE private.net_de_review_jobs SET state='leased',attempts=attempts+1,
          lease_token=token,lease_expires_at=v_now+interval '30 minutes'
          WHERE domain=rec.domain;
        INSERT INTO private.net_de_review_attempts(token,domain,claimed_at) VALUES(token,rec.domain,v_now);
        v_items:=v_items||jsonb_build_array(jsonb_build_object('domain',rec.domain,'lease_token',token));
      END IF;
    END LOOP;
  END IF;
  RETURN jsonb_build_object('contract','net-de-cycle-v1','status','claimed',
    'claimed',jsonb_array_length(v_items),'items',v_items,'published',0);
END;
$fn$;

CREATE OR REPLACE FUNCTION private.net_de_cycle_record(p_domain text,p_token uuid,p_finding jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE
  cfg private.net_de_cycle_policy%ROWTYPE; j private.net_de_review_jobs%ROWTYPE;
  v_now timestamptz:=clock_timestamp(); v_outcome text; v_state text; v_disposition text;
  v_saved jsonb; v_url text; v_key text;
BEGIN
  PERFORM private.net_eu_engine1_route_lock();
  PERFORM pg_advisory_xact_lock(hashtextextended('net-de-overture1-intake',0));
  v_now:=clock_timestamp();
  SELECT * INTO STRICT cfg FROM private.net_de_cycle_policy WHERE singleton;
  IF NOT cfg.enabled OR cfg.authorized_until<=v_now THEN
    RAISE EXCEPTION 'DE cycle disabled';
  END IF;
  SELECT * INTO j FROM private.net_de_review_jobs WHERE domain=p_domain FOR UPDATE;
  IF NOT FOUND OR j.state<>'leased' OR p_token IS NULL
      OR j.lease_token IS DISTINCT FROM p_token OR j.lease_expires_at<=v_now THEN
    RAISE EXCEPTION 'DE cycle: invalid/expired lease';
  END IF;
  IF jsonb_typeof(p_finding) IS DISTINCT FROM 'object' OR pg_column_size(p_finding)>8192 THEN
    RAISE EXCEPTION 'DE cycle: invalid finding';
  END IF;
  v_outcome:=p_finding->>'outcome';
  IF v_outcome IS NULL OR v_outcome NOT IN ('supported','insufficient_evidence','source_unreachable') THEN
    RAISE EXCEPTION 'DE cycle: invalid outcome';
  END IF;
  IF v_outcome<>'supported' THEN
    IF p_finding<>jsonb_build_object('outcome',v_outcome) THEN
      RAISE EXCEPTION 'DE cycle: unexpected finding fields';
    END IF;
  ELSE
    IF NOT (p_finding ?& ARRAY['outcome','legal_name','role','country_code','source_url',
      'impressum_source_url','terms_checked','terms_source_url','restriction_detected',
      'rights_attested','publication_eligible'])
      OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_finding) k WHERE k NOT IN
      ('outcome','legal_name','role','country_code','source_url','impressum_source_url',
       'terms_checked','terms_source_url','restriction_detected','rights_attested','publication_eligible'))
      OR p_finding->'rights_attested' IS DISTINCT FROM 'false'::jsonb
      OR p_finding->'publication_eligible' IS DISTINCT FROM 'false'::jsonb
      OR p_finding->>'country_code' IS DISTINCT FROM 'DE'
      OR coalesce(p_finding->>'role','') NOT IN ('producer','trader_distributor','processor_service_provider','end_user')
      OR jsonb_typeof(p_finding->'legal_name') IS DISTINCT FROM 'string'
      OR char_length(btrim(p_finding->>'legal_name')) NOT BETWEEN 5 AND 120
      OR p_finding->>'legal_name' ~ '[@<>[:cntrl:]]'
      OR jsonb_typeof(p_finding->'restriction_detected') IS DISTINCT FROM 'boolean'
      OR jsonb_typeof(p_finding->'terms_checked') IS DISTINCT FROM 'boolean'
      OR NOT private.net_de_cycle_official_url(p_finding->>'source_url',p_domain)
      OR ((p_finding->>'terms_checked')::boolean IS DISTINCT FROM ((p_finding->>'terms_source_url') IS NOT NULL)) THEN
      RAISE EXCEPTION 'DE cycle: unsupported evidence shape';
    END IF;
    FOREACH v_key IN ARRAY ARRAY['impressum_source_url','terms_source_url'] LOOP
      IF jsonb_typeof(p_finding->v_key) NOT IN ('string','null')
        OR (p_finding->>v_key IS NOT NULL AND NOT private.net_de_cycle_official_url(p_finding->>v_key,p_domain)) THEN
        RAISE EXCEPTION 'DE cycle: invalid official evidence URL';
      END IF;
    END LOOP;
  END IF;

  SELECT disposition INTO v_disposition FROM private.net_de_overture1_reconcile(ARRAY[p_domain]);
  IF v_disposition IS DISTINCT FROM 'already_in_de_queue' OR NOT private.net_eu_engine1_de_handoff_allowed(p_domain) THEN
    v_state:='held'; v_outcome:='held'; v_saved:=NULL;
  ELSIF v_outcome='source_unreachable' THEN
    v_state:=CASE WHEN j.attempts>=4 THEN 'exhausted' ELSE 'retry' END;
    v_saved:=NULL;
  ELSIF v_outcome='insufficient_evidence' THEN
    v_state:='insufficient_evidence'; v_saved:=NULL;
  ELSE
    v_state:=CASE WHEN (p_finding->>'restriction_detected')::boolean
      THEN 'evidence_restricted' ELSE 'evidence_supported' END;
    IF v_state='evidence_restricted' THEN v_outcome:='restricted'; END IF;
    v_saved:=p_finding;
  END IF;

  UPDATE private.net_de_review_jobs SET state=v_state,
    due_at=CASE WHEN v_state='retry' THEN v_now+private.net_de_cycle_backoff(j.attempts) ELSE v_now END,
    lease_token=NULL,lease_expires_at=NULL,last_finding=v_saved,checked_at=v_now WHERE domain=p_domain;
  UPDATE private.net_de_review_attempts SET finished_at=v_now,outcome=v_outcome
    WHERE token=p_token AND outcome='claimed';
  IF NOT FOUND THEN RAISE EXCEPTION 'DE cycle: missing attempt ledger'; END IF;
  RETURN jsonb_build_object('contract','net-de-cycle-v1','status','recorded',
    'state',v_state,'published',0,'publication_eligible',false);
END;
$fn$;


-- C1: preserve only exact self-handoff observations. All original conflict,
-- provenance, cap and replay checks remain intact. No old migration edited.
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
