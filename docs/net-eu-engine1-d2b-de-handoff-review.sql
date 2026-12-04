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

