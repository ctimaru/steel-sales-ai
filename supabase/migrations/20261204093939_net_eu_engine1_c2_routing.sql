-- C2: private reservations for national adapters. No adapter execution,
-- external calls, publication, service grants or cron. D must implement a
-- transactional national handoff before any operational activation.
CREATE TABLE private.net_eu_engine1_route_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  expires_at timestamptz,
  daily_cap integer NOT NULL DEFAULT 0 CHECK(daily_cap BETWEEN 0 AND 5000),
  CHECK(NOT enabled OR (expires_at IS NOT NULL AND daily_cap>0))
);
INSERT INTO private.net_eu_engine1_route_policy DEFAULT VALUES;
CREATE TABLE private.net_eu_engine1_route_markets (
  country text PRIMARY KEY CHECK(country IN ('RO','DE')),
  enabled boolean NOT NULL DEFAULT false,
  daily_cap integer NOT NULL DEFAULT 0 CHECK(daily_cap BETWEEN 0 AND 5000),
  max_inflight integer NOT NULL DEFAULT 0 CHECK(max_inflight BETWEEN 0 AND 100),
  CHECK(NOT enabled OR (daily_cap>0 AND max_inflight>0))
);
INSERT INTO private.net_eu_engine1_route_markets(country) VALUES('RO'),('DE');
CREATE TABLE private.net_eu_engine1_route_jobs (
  country text NOT NULL,
  domain text NOT NULL,
  gers_id uuid NOT NULL,
  state text NOT NULL CHECK(state IN ('leased','retry','held','exhausted')),
  attempts integer NOT NULL CHECK(attempts BETWEEN 1 AND 4),
  due_at timestamptz NOT NULL,
  token uuid UNIQUE,
  lease_expires_at timestamptz,
  CHECK((state='leased' AND token IS NOT NULL AND lease_expires_at IS NOT NULL)
     OR (state<>'leased' AND token IS NULL AND lease_expires_at IS NULL)),
  PRIMARY KEY(country,domain,gers_id),
  FOREIGN KEY(country,domain,gers_id) REFERENCES private.net_eu_engine1_queue(country,domain,gers_id)
);
CREATE INDEX net_eu_engine1_route_jobs_due_idx ON private.net_eu_engine1_route_jobs(country,state,due_at);
CREATE TABLE private.net_eu_engine1_route_attempts (
  token uuid PRIMARY KEY,
  country text NOT NULL,
  domain text NOT NULL,
  gers_id uuid NOT NULL,
  attempt integer NOT NULL CHECK(attempt BETWEEN 1 AND 4),
  claimed_at timestamptz NOT NULL,
  outcome text NOT NULL DEFAULT 'claimed' CHECK(outcome IN ('claimed','lease_expired','retry','held')),
  finished_at timestamptz,
  CHECK((outcome='claimed')=(finished_at IS NULL)),
  UNIQUE(country,domain,gers_id,attempt),
  FOREIGN KEY(country,domain,gers_id) REFERENCES private.net_eu_engine1_route_jobs(country,domain,gers_id)
);
CREATE INDEX net_eu_engine1_route_attempts_day_idx ON private.net_eu_engine1_route_attempts(claimed_at,country);
ALTER TABLE private.net_eu_engine1_route_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_route_markets ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_route_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_route_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_eu_engine1_route_policy,private.net_eu_engine1_route_markets,
 private.net_eu_engine1_route_jobs,private.net_eu_engine1_route_attempts
 FROM PUBLIC,anon,authenticated,service_role;

-- Serialize C1 intake and C2 routing against the same singleton row. UPDATE
-- also prevents stale repeatable-read snapshots from issuing another lease.
-- National workers do NOT share this lock. D must atomically recheck and
-- insert/reserve in the target national queue before any website fetch.
CREATE FUNCTION private.net_eu_engine1_route_lock()
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
BEGIN
 UPDATE private.net_eu_engine1_policy SET lock_version=lock_version+1 WHERE singleton;
 IF NOT FOUND THEN RAISE EXCEPTION 'EU routing: C1 policy absent'; END IF;
END;
$$;
CREATE FUNCTION private.net_eu_engine1_route_backoff(p_attempt integer)
RETURNS interval LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path TO '' AS $$
 SELECT CASE p_attempt WHEN 1 THEN interval '1 hour' WHEN 2 THEN interval '6 hours' ELSE interval '24 hours' END
$$;

-- Reconcile against current catalogs and GERS provenance, not stale C1
-- decisions. Read-only under the shared lock; no rights override.
CREATE FUNCTION private.net_eu_engine1_route_reason(p_country text,p_domain text,p_gers uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE v_reason text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_queue q
   WHERE (q.country,q.domain,q.gers_id)=(p_country,p_domain,p_gers) AND q.state='awaiting_adapter') THEN
   RETURN 'queue_held';
 END IF;
 SELECT disposition INTO STRICT v_reason FROM private.net_de_overture1_reconcile(ARRAY[p_domain]);
 IF v_reason<>'net_new_domain' THEN RETURN v_reason; END IF;
 IF EXISTS(SELECT 1 FROM private.net_it_overture_provenance WHERE overture_gers_id::text=p_gers::text)
  OR EXISTS(SELECT 1 FROM private.net_ro_overture_leads WHERE gers_id::text=p_gers::text)
  OR EXISTS(SELECT 1 FROM private.net_de_overture_leads WHERE gers_id::text=p_gers::text) THEN
   RETURN 'national_gers_hold';
 END IF;
 RETURN 'net_new_domain';
END;
$$;

CREATE FUNCTION private.net_eu_engine1_route_claim(p_country text,p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE cfg private.net_eu_engine1_route_policy%ROWTYPE;
 market private.net_eu_engine1_route_markets%ROWTYPE;
 rec record; v_now timestamptz; v_day timestamptz; v_total bigint; v_country bigint;
 v_inflight bigint; v_limit integer; v_reason text; v_token uuid; v_attempt integer;
 v_items jsonb:='[]'::jsonb; v_held integer:=0;
BEGIN
 IF p_country IS NULL OR p_country NOT IN ('RO','DE') OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN
   RAISE EXCEPTION 'EU routing: invalid scope or limit';
 END IF;
 PERFORM private.net_eu_engine1_route_lock();
 SELECT * INTO STRICT cfg FROM private.net_eu_engine1_route_policy WHERE singleton FOR UPDATE;
 SELECT * INTO STRICT market FROM private.net_eu_engine1_route_markets WHERE country=p_country FOR UPDATE;
 v_now:=clock_timestamp(); v_day:=date_trunc('day',v_now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 IF NOT cfg.enabled OR cfg.expires_at IS NULL OR cfg.expires_at<=v_now OR NOT market.enabled THEN
   RAISE EXCEPTION 'EU routing: disabled or expired';
 END IF;
 -- Recover expired leases and invalidate ones whose C1 identity was held.
 -- Maximum active reservations per market is independently bounded.
 WITH obsolete AS MATERIALIZED (
   SELECT j.country,j.domain,j.gers_id,j.token,
     CASE WHEN q.state='held' THEN 'held' ELSE 'lease_expired' END AS outcome
   FROM private.net_eu_engine1_route_jobs j
   JOIN private.net_eu_engine1_queue q USING(country,domain,gers_id)
   WHERE j.country=p_country AND j.state='leased'
     AND (q.state='held' OR j.lease_expires_at<=v_now)
 ), updated AS (
   UPDATE private.net_eu_engine1_route_jobs j
     SET state=CASE WHEN o.outcome='held' THEN 'held'
       WHEN j.attempts>=4 THEN 'exhausted' ELSE 'retry' END,
       due_at=v_now+private.net_eu_engine1_route_backoff(j.attempts),
       token=NULL,lease_expires_at=NULL
     FROM obsolete o WHERE (j.country,j.domain,j.gers_id)=(o.country,o.domain,o.gers_id)
     RETURNING o.token,o.outcome
 )
 UPDATE private.net_eu_engine1_route_attempts a SET outcome=u.outcome,finished_at=v_now
   FROM updated u WHERE a.token=u.token AND a.outcome='claimed';
 SELECT count(*),count(*) FILTER(WHERE country=p_country) INTO v_total,v_country
   FROM private.net_eu_engine1_route_attempts WHERE claimed_at>=v_day;
 SELECT count(*) INTO v_inflight FROM private.net_eu_engine1_route_jobs
   WHERE country=p_country AND state='leased';
 v_limit:=least(p_limit,greatest(0,cfg.daily_cap-v_total),
   greatest(0,market.daily_cap-v_country),greatest(0,market.max_inflight-v_inflight))::integer;
 IF v_limit=0 THEN RETURN jsonb_build_object('status','capacity','leases',v_items,'held',0,'published',0); END IF;
 -- Bound work even if many candidates become ineligible; no repeated scan
 -- of held rows. Deterministic FIFO with a stable identity tie-break.
 FOR rec IN SELECT q.country,q.domain,q.gers_id,coalesce(j.attempts,0) AS previous_attempts
   FROM private.net_eu_engine1_queue q LEFT JOIN private.net_eu_engine1_route_jobs j USING(country,domain,gers_id)
   WHERE q.country=p_country AND q.state='awaiting_adapter'
     AND (j.country IS NULL OR (j.state='retry' AND j.attempts<4 AND j.due_at<=v_now))
   ORDER BY q.created_at,q.domain,q.gers_id LIMIT 100
 LOOP
   EXIT WHEN jsonb_array_length(v_items)>=v_limit;
   v_reason:=private.net_eu_engine1_route_reason(rec.country,rec.domain,rec.gers_id);
   IF v_reason<>'net_new_domain' THEN
     UPDATE private.net_eu_engine1_queue SET state='held',disposition=v_reason
       WHERE (country,domain,gers_id)=(rec.country,rec.domain,rec.gers_id) AND state='awaiting_adapter';
     UPDATE private.net_eu_engine1_route_jobs SET state='held'
       WHERE (country,domain,gers_id)=(rec.country,rec.domain,rec.gers_id) AND state='retry';
     v_held:=v_held+1; CONTINUE;
   END IF;
   v_token:=gen_random_uuid(); v_attempt:=rec.previous_attempts+1;
   INSERT INTO private.net_eu_engine1_route_jobs(country,domain,gers_id,state,attempts,due_at,token,lease_expires_at)
     VALUES(rec.country,rec.domain,rec.gers_id,'leased',v_attempt,v_now,v_token,v_now+interval '15 minutes')
     ON CONFLICT(country,domain,gers_id) DO UPDATE SET state='leased',attempts=EXCLUDED.attempts,
       due_at=EXCLUDED.due_at,token=EXCLUDED.token,lease_expires_at=EXCLUDED.lease_expires_at;
   INSERT INTO private.net_eu_engine1_route_attempts(token,country,domain,gers_id,attempt,claimed_at)
     VALUES(v_token,rec.country,rec.domain,rec.gers_id,v_attempt,v_now);
   v_items:=v_items||jsonb_build_array(jsonb_build_object('country',rec.country,'domain',rec.domain,
     'gers_id',rec.gers_id,'token',v_token,'expires_at',v_now+interval '15 minutes',
     'adapter',CASE rec.country WHEN 'RO' THEN 'ro_first_party' ELSE 'de_first_party' END));
 END LOOP;
 RETURN jsonb_build_object('status','reserved_only','leases',v_items,'held',v_held,'published',0);
END;
$$;

-- Readiness validation must be called again within D's future atomic
-- national-queue transaction. This returns no success/completion transition
-- and cannot authorize a separate network request.
CREATE FUNCTION private.net_eu_engine1_route_validate(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE j private.net_eu_engine1_route_jobs%ROWTYPE;
 cfg private.net_eu_engine1_route_policy%ROWTYPE; market private.net_eu_engine1_route_markets%ROWTYPE;
 v_now timestamptz; v_reason text; v_pointer jsonb;
BEGIN
 IF p_token IS NULL THEN RAISE EXCEPTION 'EU routing: invalid token'; END IF;
 PERFORM private.net_eu_engine1_route_lock();
 SELECT * INTO STRICT cfg FROM private.net_eu_engine1_route_policy WHERE singleton FOR UPDATE;
 SELECT * INTO j FROM private.net_eu_engine1_route_jobs WHERE token=p_token;
 v_now:=clock_timestamp();
 IF NOT FOUND OR j.state<>'leased' OR j.lease_expires_at<=v_now THEN
   RAISE EXCEPTION 'EU routing: invalid or expired lease';
 END IF;
 SELECT * INTO STRICT market FROM private.net_eu_engine1_route_markets WHERE country=j.country FOR UPDATE;
 IF NOT cfg.enabled OR cfg.expires_at IS NULL OR cfg.expires_at<=v_now OR NOT market.enabled THEN
   RAISE EXCEPTION 'EU routing: disabled or expired';
 END IF;
 v_reason:=private.net_eu_engine1_route_reason(j.country,j.domain,j.gers_id);
 IF v_reason='net_new_domain' THEN
   SELECT m.value INTO v_pointer FROM private.net_eu_engine1_queue q
     JOIN private.net_eu_engine1_windows w ON w.provider='overture' AND w.contract='net-eu-discovery-plan-v1'
       AND (w.country,w.release,w.page)=(q.country,q.first_release,q.first_page)
     CROSS JOIN LATERAL jsonb_array_elements(w.manifest) m
     WHERE (q.country,q.domain,q.gers_id)=(j.country,j.domain,j.gers_id)
       AND m.value->>'domain'=j.domain AND m.value->>'gers_id'=j.gers_id::text;
   IF v_pointer IS NULL THEN v_reason:='missing_source_manifest'; END IF;
 END IF;
 IF v_reason<>'net_new_domain' THEN
   UPDATE private.net_eu_engine1_queue SET state='held',disposition=v_reason
     WHERE (country,domain,gers_id)=(j.country,j.domain,j.gers_id) AND state='awaiting_adapter';
   UPDATE private.net_eu_engine1_route_jobs SET state='held',token=NULL,lease_expires_at=NULL
     WHERE token=p_token;
   UPDATE private.net_eu_engine1_route_attempts SET outcome='held',finished_at=v_now
     WHERE token=p_token AND outcome='claimed';
   IF NOT FOUND THEN RAISE EXCEPTION 'EU routing: missing attempt ledger'; END IF;
   RETURN jsonb_build_object('status','held','reason',v_reason,'published',0);
 END IF;
 RETURN jsonb_build_object('status','validated_only','pointer',v_pointer,
   'token',p_token,'country',j.country,'expires_at',j.lease_expires_at,'published',0);
END;
$$;

-- Explicit negative settlement only. A successful handoff requires D's
-- transactional write to the real national queue; no fake "completed" state.
CREATE FUNCTION private.net_eu_engine1_route_retry(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE j private.net_eu_engine1_route_jobs%ROWTYPE; v_now timestamptz;
 v_state text; v_reason text;
BEGIN
 IF p_token IS NULL THEN RAISE EXCEPTION 'EU routing: invalid token'; END IF;
 PERFORM private.net_eu_engine1_route_lock();
 SELECT * INTO j FROM private.net_eu_engine1_route_jobs WHERE token=p_token;
 v_now:=clock_timestamp();
 IF NOT FOUND OR j.state<>'leased' OR j.lease_expires_at<=v_now THEN
   RAISE EXCEPTION 'EU routing: invalid or expired lease';
 END IF;
 v_reason:=private.net_eu_engine1_route_reason(j.country,j.domain,j.gers_id);
 v_state:=CASE WHEN v_reason<>'net_new_domain' THEN 'held' WHEN j.attempts>=4 THEN 'exhausted' ELSE 'retry' END;
 IF v_state='held' THEN
   UPDATE private.net_eu_engine1_queue SET state='held',disposition=v_reason
     WHERE (country,domain,gers_id)=(j.country,j.domain,j.gers_id) AND state='awaiting_adapter';
 END IF;
 UPDATE private.net_eu_engine1_route_jobs SET state=v_state,
   due_at=v_now+private.net_eu_engine1_route_backoff(j.attempts),token=NULL,lease_expires_at=NULL WHERE token=p_token;
 UPDATE private.net_eu_engine1_route_attempts SET outcome=CASE WHEN v_state='held' THEN 'held' ELSE 'retry' END,
   finished_at=v_now WHERE token=p_token AND outcome='claimed';
 IF NOT FOUND THEN RAISE EXCEPTION 'EU routing: missing attempt ledger'; END IF;
 RETURN jsonb_build_object('status',v_state,'published',0);
END;
$$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_route_lock(),private.net_eu_engine1_route_backoff(integer),
 private.net_eu_engine1_route_reason(text,text,uuid),private.net_eu_engine1_route_claim(text,integer),
 private.net_eu_engine1_route_validate(uuid),private.net_eu_engine1_route_retry(uuid)
 FROM PUBLIC,anon,authenticated,service_role;
