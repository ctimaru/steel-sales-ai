-- DE-AUTO1.C2 review candidate. Maintenance-only; no public RPC or new grants.
-- Requires the exact B migration 20261202140313_net_de_auto1_private_intake.sql.
BEGIN;

CREATE TABLE private.net_de_cycle_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  authorized_until timestamptz,
  batch_cap integer NOT NULL DEFAULT 6 CHECK (batch_cap BETWEEN 1 AND 50),
  daily_cap integer NOT NULL DEFAULT 6 CHECK (daily_cap BETWEEN 1 AND 5000),
  CHECK (NOT enabled OR authorized_until IS NOT NULL)
);
INSERT INTO private.net_de_cycle_policy(singleton) VALUES (true);

CREATE TABLE private.net_de_review_jobs (
  domain text PRIMARY KEY REFERENCES private.net_de_overture_leads(canonical_domain),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN
    ('pending','leased','retry','exhausted','held','insufficient_evidence','evidence_supported','evidence_restricted')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 4),
  due_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_expires_at timestamptz,
  last_finding jsonb,
  checked_at timestamptz,
  CHECK ((state='leased' AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL)
    OR (state<>'leased' AND lease_token IS NULL AND lease_expires_at IS NULL))
);
CREATE INDEX net_de_review_jobs_due_idx ON private.net_de_review_jobs(due_at,domain)
  WHERE state IN ('pending','retry');
CREATE TABLE private.net_de_review_attempts (
  token uuid PRIMARY KEY,
  domain text NOT NULL REFERENCES private.net_de_review_jobs(domain),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  outcome text NOT NULL DEFAULT 'claimed' CHECK (outcome IN
    ('claimed','lease_expired','held','source_unreachable','insufficient_evidence','supported','restricted'))
);
CREATE INDEX net_de_review_attempts_day_idx ON private.net_de_review_attempts(claimed_at);
ALTER TABLE private.net_de_cycle_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_de_review_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_de_review_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_de_cycle_policy,private.net_de_review_jobs,private.net_de_review_attempts
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.net_de_cycle_backoff(p_attempt integer)
RETURNS interval LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT CASE p_attempt WHEN 1 THEN interval '24 hours' WHEN 2 THEN interval '72 hours'
  ELSE interval '7 days' END $$;

CREATE FUNCTION private.net_de_cycle_official_url(p_url text,p_domain text)
RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT coalesce(length(p_url) BETWEEN 9 AND 1200
  AND p_url ~ '^https://[a-z0-9.-]+(/[^?#[:cntrl:]\\]*)?$'
  AND split_part(split_part(p_url,'://',2),'/',1) IN (p_domain,'www.'||p_domain),false) $$;

CREATE FUNCTION private.net_de_cycle_claim(p_limit integer DEFAULT 6)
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
  PERFORM pg_advisory_xact_lock(hashtextextended('net-de-overture1-intake',0));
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
      IF rec.disposition<>'already_in_de_queue' THEN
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

CREATE FUNCTION private.net_de_cycle_record(p_domain text,p_token uuid,p_finding jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE
  cfg private.net_de_cycle_policy%ROWTYPE; j private.net_de_review_jobs%ROWTYPE;
  v_now timestamptz:=clock_timestamp(); v_outcome text; v_state text; v_disposition text;
  v_saved jsonb; v_url text; v_key text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('net-de-overture1-intake',0));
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
  IF v_disposition IS DISTINCT FROM 'already_in_de_queue' THEN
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

REVOKE ALL ON FUNCTION private.net_de_cycle_backoff(integer),
  private.net_de_cycle_official_url(text,text),private.net_de_cycle_claim(integer),
  private.net_de_cycle_record(text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
