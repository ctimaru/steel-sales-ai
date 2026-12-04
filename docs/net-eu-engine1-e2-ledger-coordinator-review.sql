-- E2: private ledger-backed shadow snapshot and explicit atomic coordinator.
-- No scheduler, network calls, publication, activation, or new role grants.
-- Existing C2 and native handoff functions remain authoritative.
CREATE TABLE private.net_eu_engine1_dispatch_control (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 expires_at timestamptz,
 cycle_limit integer NOT NULL DEFAULT 6 CHECK(cycle_limit BETWEEN 1 AND 100),
 next_country text NOT NULL DEFAULT 'RO' CHECK(next_country IN ('RO','DE')),
 revision bigint NOT NULL DEFAULT 0 CHECK(revision>=0),
 CHECK(NOT enabled OR expires_at IS NOT NULL)
);
INSERT INTO private.net_eu_engine1_dispatch_control DEFAULT VALUES;

-- Explicit, expiring operator attestation of the independently verified
-- staging/canary. No inferred readiness from table existence or enabled flags.
CREATE TABLE private.net_eu_engine1_dispatch_markets (
 country text PRIMARY KEY CHECK(country IN ('RO','DE')),
 weight integer NOT NULL DEFAULT 1 CHECK(weight BETWEEN 1 AND 3),
 verified_at timestamptz,
 verified_until timestamptz,
 evidence_ref text,
 CHECK ((verified_at IS NULL AND verified_until IS NULL AND evidence_ref IS NULL)
   OR (verified_at IS NOT NULL AND verified_until IS NOT NULL
       AND verified_until>verified_at AND verified_until<=verified_at+interval '7 days'
       AND evidence_ref IS NOT NULL AND char_length(btrim(evidence_ref)) BETWEEN 20 AND 500))
);
INSERT INTO private.net_eu_engine1_dispatch_markets(country) VALUES('RO'),('DE');

CREATE TABLE private.net_eu_engine1_dispatch_cycles (
 cycle_id uuid PRIMARY KEY,
 request jsonb NOT NULL CHECK(jsonb_typeof(request)='object'),
 result jsonb NOT NULL CHECK(jsonb_typeof(result)='object'),
 completed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX net_eu_engine1_dispatch_cycles_at_idx
 ON private.net_eu_engine1_dispatch_cycles(completed_at);
ALTER TABLE private.net_eu_engine1_dispatch_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_dispatch_markets ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_dispatch_cycles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_eu_engine1_dispatch_control,
 private.net_eu_engine1_dispatch_markets,private.net_eu_engine1_dispatch_cycles
 FROM PUBLIC,anon,authenticated,service_role;

-- A single SQL statement supplies one MVCC snapshot and one database clock.
-- Ready means structurally eligible, NOT a fresh catalog/rights clearance.
-- C2 revalidates the latter at claim and D2B at handoff.
-- DE has no independent shared intake ledger: its existing handoff ceiling
-- also bounds shared_intake_remaining. RO shares the actual refill ledger.
CREATE FUNCTION private.net_eu_engine1_dispatch_snapshot()
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path=''
AS $$
 WITH stamp AS MATERIALIZED (SELECT clock_timestamp() AS observed_at),
 t AS MATERIALIZED (
   SELECT observed_at,date_trunc('day',observed_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS day_start
   FROM stamp
 ),
 route_counts AS MATERIALIZED (
   SELECT count(*) AS total,
      count(*) FILTER(WHERE a.country='RO') AS ro,
      count(*) FILTER(WHERE a.country='DE') AS de
   FROM private.net_eu_engine1_route_attempts a CROSS JOIN t
   WHERE a.claimed_at>=t.day_start
 ),
 ro_counts AS MATERIALIZED (
   SELECT
    (SELECT count(*) FROM private.net_eu_engine1_ro_handoffs h WHERE h.handed_off_at>=t.day_start) AS handoffs,
    (SELECT count(*) FROM private.net_ro_auto1_crawl_log l WHERE l.claimed_at>=t.day_start) AS crawls,
    (SELECT coalesce(sum(f.received),0) FROM private.net_ro_auto1_feed_pages f WHERE f.completed_at>=t.day_start) AS refill,
    (SELECT count(*)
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
       AND NOT EXISTS(SELECT 1 FROM private.network_ro14c_publication_links l WHERE l.seed_id=s.id OR l.research_id=s.research_id)
    ) AS backlog
   FROM t
 ),
 de_counts AS MATERIALIZED (
   SELECT
    (SELECT count(*) FROM private.net_eu_engine1_de_handoffs h WHERE h.handed_off_at>=t.day_start) AS handoffs,
    (SELECT count(*) FROM private.net_de_review_attempts l WHERE l.claimed_at>=t.day_start) AS crawls,
    (SELECT count(*) FROM private.net_de_overture_leads l
       LEFT JOIN private.net_de_review_jobs j ON j.domain=l.canonical_domain
       WHERE j.domain IS NULL OR j.state IN ('pending','retry','leased')) AS backlog
   FROM t
 ),
 native AS MATERIALIZED (
   SELECT 'RO'::text AS country,h.enabled AS handoff_enabled,h.expires_at AS handoff_expires_at,
     n.enabled AND n.refill_enabled AS native_enabled,n.valid_until AS native_expires_at,
     greatest(0,least(h.daily_cap,n.daily_crawl_cap)-r.handoffs) AS handoff_remaining,
     greatest(0,5000-r.refill-r.handoffs) AS shared_intake_remaining,
     greatest(0,n.daily_crawl_cap-r.crawls) AS native_crawl_remaining,
     r.backlog AS native_backlog,h.backlog_cap AS native_backlog_cap
   FROM private.net_eu_engine1_ro_handoff_policy h CROSS JOIN private.net_ro_auto1_policy n CROSS JOIN ro_counts r
   WHERE h.singleton AND n.singleton
   UNION ALL
   SELECT 'DE'::text,h.enabled,h.expires_at,n.enabled,n.authorized_until,
     greatest(0,least(h.daily_cap,n.daily_cap)-d.handoffs),
     greatest(0,least(h.daily_cap,n.daily_cap)-d.handoffs),
     greatest(0,n.daily_cap-d.crawls),d.backlog,h.backlog_cap
   FROM private.net_eu_engine1_de_handoff_policy h CROSS JOIN private.net_de_cycle_policy n CROSS JOIN de_counts d
   WHERE h.singleton AND n.singleton
 ),
 eu AS MATERIALIZED (
   SELECT m.country,m.enabled AS route_enabled,m.max_inflight AS inflight_cap,
    greatest(0,m.daily_cap-CASE m.country WHEN 'RO' THEN r.ro ELSE r.de END) AS route_remaining,
    (SELECT count(*) FROM private.net_eu_engine1_queue q
      JOIN private.net_eu_engine1_adapter_evidence e USING(country,domain,gers_id)
      LEFT JOIN private.net_eu_engine1_route_jobs j USING(country,domain,gers_id)
      WHERE q.country=m.country AND q.state='awaiting_adapter' AND e.state='prepared'
        AND (e.source_release,e.source_page)=(q.first_release,q.first_page)
        AND (j.country IS NULL OR (j.state='retry' AND j.attempts<4 AND j.due_at<=t.observed_at))
    ) AS ready_count,
    (SELECT count(*) FROM private.net_eu_engine1_route_jobs j
      JOIN private.net_eu_engine1_queue q USING(country,domain,gers_id)
      WHERE j.country=m.country AND j.state='leased' AND q.state<>'held'
        AND j.lease_expires_at>t.observed_at
    ) AS inflight
   FROM private.net_eu_engine1_route_markets m CROSS JOIN route_counts r CROSS JOIN t
 ),
 state AS (
   SELECT jsonb_build_object(
     'utc_day',to_char(t.day_start AT TIME ZONE 'UTC','YYYY-MM-DD'),
     'cycle_limit',d.cycle_limit,'next_country',d.next_country,'revision',d.revision,
     'global_capacity',jsonb_build_object(
       'enabled',p.enabled AND d.enabled,
       'expires_at',least(p.expires_at,d.expires_at),
       'route_remaining',greatest(0,p.daily_cap-r.total)),
     'markets',coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'country',e.country,
          'activation_ready',coalesce(a.verified_at<=t.observed_at AND a.verified_until>t.observed_at,false),
          'route_enabled',e.route_enabled,'route_expires_at',p.expires_at,
          'handoff_enabled',n.handoff_enabled,
          'handoff_expires_at',least(n.handoff_expires_at,a.verified_until),
          'native_enabled',n.native_enabled,'native_expires_at',n.native_expires_at,
          'ready_count',e.ready_count,'route_remaining',e.route_remaining,
          'handoff_remaining',n.handoff_remaining,'shared_intake_remaining',n.shared_intake_remaining,
          'native_crawl_remaining',n.native_crawl_remaining,'native_backlog',n.native_backlog,
          'native_backlog_cap',n.native_backlog_cap,'inflight',e.inflight,
          'inflight_cap',e.inflight_cap,'weight',a.weight,
          'readiness_verified_at',a.verified_at,'readiness_verified_until',a.verified_until)
          ORDER BY e.country)
        FROM eu e JOIN native n USING(country)
          JOIN private.net_eu_engine1_dispatch_markets a USING(country)
     ),'[]'::jsonb)
   ) AS value,t.observed_at
   FROM private.net_eu_engine1_route_policy p CROSS JOIN private.net_eu_engine1_dispatch_control d
     CROSS JOIN route_counts r CROSS JOIN t WHERE p.singleton AND d.singleton
 )
 SELECT jsonb_build_object('contract','net-eu-dispatch-ledger-v1',
   'observed_at',observed_at,'state',value,'fingerprint',md5(value::text))
 FROM state
$$;

-- An explicitly authorized maintenance caller submits E1's allocation.
-- The checksum is a drift detector, not authentication. Every ceiling is
-- independently enforced here; the existing C2/D2B functions do fresh
-- identity/rights checks. No request can override the native policies.
-- All writes for a cycle (including cursor and result) are one transaction.
CREATE FUNCTION private.net_eu_engine1_dispatch_commit(p_request jsonb,p_commit boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE
 v_id uuid; v_seen timestamptz; v_now timestamptz; v_until timestamptz;
 v_state jsonb; v_snapshot jsonb; v_global jsonb; v_market jsonb;
 v_previous private.net_eu_engine1_dispatch_cycles%ROWTYPE;
 v_alloc jsonb; v_total integer; v_count integer; v_cap integer;
 v_claim jsonb; v_lease jsonb; v_handoff jsonb; v_outcomes jsonb:='{}'::jsonb;
 v_country text; v_claimed integer; v_delivered integer; v_held integer;
 v_result jsonb; v_delivered_total integer:=0;
BEGIN
 -- Advisory locks serialize native ledger writers but cannot refresh an
 -- earlier REPEATABLE READ/SERIALIZABLE snapshot. Native RO refill does
 -- not advance the EU singleton fence. Reject before any write or replay.
 IF current_setting('transaction_isolation') IS DISTINCT FROM 'read committed'
 THEN RAISE EXCEPTION 'EU dispatch: READ COMMITTED required' USING ERRCODE='25001'; END IF;
 IF p_commit IS DISTINCT FROM true OR jsonb_typeof(p_request) IS DISTINCT FROM 'object'
    OR pg_column_size(p_request)>4000
    OR NOT coalesce(p_request->>'contract'='net-eu-dispatch-request-v1'
      AND p_request-ARRAY['contract','cycle_id','observed_at','fingerprint','allocations','next_country']='{}'::jsonb
      AND (p_request->>'cycle_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND (p_request->>'observed_at') ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$'
      AND (p_request->>'fingerprint') ~ '^[0-9a-f]{32}$'
      AND p_request->>'next_country' IN ('RO','DE'),false)
 THEN RAISE EXCEPTION 'EU dispatch: explicit valid request required'; END IF;
 v_alloc:=p_request->'allocations';
 IF NOT coalesce(jsonb_typeof(v_alloc)='object' AND v_alloc-ARRAY['RO','DE']='{}'::jsonb
    AND jsonb_typeof(v_alloc->'RO')='number' AND jsonb_typeof(v_alloc->'DE')='number'
    AND v_alloc->>'RO' ~ '^(0|[1-9][0-9]?)$' AND v_alloc->>'DE' ~ '^(0|[1-9][0-9]?)$',false)
 THEN RAISE EXCEPTION 'EU dispatch: invalid allocations'; END IF;
 v_total:=(v_alloc->>'RO')::integer+(v_alloc->>'DE')::integer;
 IF v_total NOT BETWEEN 1 AND 100 OR (v_alloc->>'RO')::integer>50 OR (v_alloc->>'DE')::integer>50
 THEN RAISE EXCEPTION 'EU dispatch: bounded positive cycle required'; END IF;
 v_id:=(p_request->>'cycle_id')::uuid; v_seen:=(p_request->>'observed_at')::timestamptz;

 -- Consistent EU -> DE -> RO cycle -> RO publisher lock order.
 -- Reuse existing locks; do not hold them across network or AI calls.
 PERFORM private.net_eu_engine1_route_lock();
 SELECT * INTO v_previous FROM private.net_eu_engine1_dispatch_cycles WHERE cycle_id=v_id;
 IF FOUND THEN
   IF v_previous.request IS DISTINCT FROM p_request THEN RAISE EXCEPTION 'EU dispatch: conflicting cycle replay'; END IF;
   RETURN v_previous.result;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('net-de-overture1-intake',0));
 PERFORM pg_advisory_xact_lock(hashtext('NET-RO-AUTO1-CYCLE'));
 PERFORM pg_advisory_xact_lock(hashtext('NET-RO1-AUTO2-VERIFIED-PUBLISHER'));
 PERFORM 1 FROM private.net_eu_engine1_dispatch_control WHERE singleton FOR UPDATE;
 PERFORM 1 FROM private.net_eu_engine1_dispatch_markets ORDER BY country FOR UPDATE;
 PERFORM 1 FROM private.net_eu_engine1_route_policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM private.net_eu_engine1_route_markets ORDER BY country FOR UPDATE;
 PERFORM 1 FROM private.net_eu_engine1_de_handoff_policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM private.net_de_cycle_policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM private.net_eu_engine1_ro_handoff_policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM private.net_ro_auto1_policy WHERE singleton FOR UPDATE;

 v_now:=clock_timestamp();
 IF v_seen>v_now OR v_seen<v_now-interval '5 minutes'
 THEN RAISE EXCEPTION 'EU dispatch: stale or future snapshot'; END IF;
 v_snapshot:=private.net_eu_engine1_dispatch_snapshot(); v_state:=v_snapshot->'state';
 IF v_snapshot->>'fingerprint' IS DISTINCT FROM p_request->>'fingerprint'
    OR jsonb_array_length(v_state->'markets') IS DISTINCT FROM 2
 THEN RAISE EXCEPTION 'EU dispatch: ledger or policy drift'; END IF;
 v_global:=v_state->'global_capacity';
 v_until:=(v_global->>'expires_at')::timestamptz;
 IF NOT coalesce((v_global->>'enabled')::boolean AND v_until>v_now
     AND v_total<=least((v_global->>'route_remaining')::integer,(v_state->>'cycle_limit')::integer),false)
 THEN RAISE EXCEPTION 'EU dispatch: global disabled, expired or capacity exceeded'; END IF;
 FOR v_market IN SELECT value FROM jsonb_array_elements(v_state->'markets') LOOP
   v_country:=v_market->>'country'; v_count:=(v_alloc->>v_country)::integer;
   IF v_count=0 THEN CONTINUE; END IF;
   IF NOT coalesce((v_market->>'activation_ready')::boolean
       AND (v_market->>'route_enabled')::boolean AND (v_market->>'handoff_enabled')::boolean
       AND (v_market->>'native_enabled')::boolean
       AND (v_market->>'route_expires_at')::timestamptz>v_now
       AND (v_market->>'handoff_expires_at')::timestamptz>v_now
       AND (v_market->>'native_expires_at')::timestamptz>v_now,false)
   THEN RAISE EXCEPTION 'EU dispatch: market not ready'; END IF;
   v_cap:=least(50,(v_market->>'ready_count')::bigint,(v_market->>'route_remaining')::integer,
      (v_market->>'handoff_remaining')::integer,(v_market->>'shared_intake_remaining')::integer,
      (v_market->>'native_crawl_remaining')::integer,
      greatest(0,(v_market->>'native_backlog_cap')::bigint-(v_market->>'native_backlog')::bigint),
      greatest(0,(v_market->>'inflight_cap')::bigint-(v_market->>'inflight')::bigint));
   IF v_count>v_cap THEN RAISE EXCEPTION 'EU dispatch: market capacity exceeded'; END IF;
   v_until:=least(v_until,(v_market->>'route_expires_at')::timestamptz,
        (v_market->>'handoff_expires_at')::timestamptz,(v_market->>'native_expires_at')::timestamptz);
 END LOOP;

 FOREACH v_country IN ARRAY ARRAY['RO','DE'] LOOP
   v_count:=(v_alloc->>v_country)::integer; v_claimed:=0; v_delivered:=0; v_held:=0;
   IF v_count>0 THEN
     IF clock_timestamp()>=v_until THEN RAISE EXCEPTION 'EU dispatch: authorization expired'; END IF;
     v_claim:=private.net_eu_engine1_route_claim(v_country,v_count);
     IF NOT coalesce(v_claim->>'status' IN ('reserved_only','capacity')
       AND jsonb_typeof(v_claim->'leases')='array'
       AND jsonb_array_length(v_claim->'leases')<=v_count
       AND v_claim->'published'='0'::jsonb,false)
     THEN RAISE EXCEPTION 'EU dispatch: unexpected claim result'; END IF;
     v_claimed:=jsonb_array_length(v_claim->'leases'); v_held:=(v_claim->>'held')::integer;
     FOR v_lease IN SELECT value FROM jsonb_array_elements(v_claim->'leases') LOOP
       IF v_lease->>'country' IS DISTINCT FROM v_country OR clock_timestamp()>=v_until
       THEN RAISE EXCEPTION 'EU dispatch: invalid or expired reservation'; END IF;
       IF v_country='RO' THEN
         v_handoff:=private.net_eu_engine1_handoff_ro((v_lease->>'token')::uuid);
       ELSE
         v_handoff:=private.net_eu_engine1_handoff_de((v_lease->>'token')::uuid);
       END IF;
       IF v_handoff->>'status'='handed_off' AND v_handoff->'national_writes'='1'::jsonb
          AND v_handoff->'published'='0'::jsonb THEN
         v_delivered:=v_delivered+1;
       ELSIF v_handoff->>'status'='held' AND v_handoff->'published'='0'::jsonb THEN
         v_held:=v_held+1;
       ELSE
         -- Unexpected quota drift or failure rolls back the entire cycle:
         -- never strand a lease or claim a delivery that did not occur.
         RAISE EXCEPTION 'EU dispatch: native handoff not settled';
       END IF;
     END LOOP;
   END IF;
   v_delivered_total:=v_delivered_total+v_delivered;
   v_outcomes:=v_outcomes||jsonb_build_object(v_country,jsonb_build_object(
      'allocated',v_count,'claimed',v_claimed,'delivered',v_delivered,'held',v_held));
 END LOOP;
 IF clock_timestamp()>=v_until OR
    to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD') IS DISTINCT FROM v_state->>'utc_day'
 THEN RAISE EXCEPTION 'EU dispatch: authorization or UTC day changed'; END IF;
 UPDATE private.net_eu_engine1_dispatch_control SET next_country=p_request->>'next_country',revision=revision+1 WHERE singleton;
 IF NOT FOUND THEN RAISE EXCEPTION 'EU dispatch: control missing'; END IF;
 v_result:=jsonb_build_object('contract','net-eu-dispatch-result-v1','cycle_id',v_id,'status','settled',
    'markets',v_outcomes,'allocated',v_total,'delivered',v_delivered_total,'published',0);
 INSERT INTO private.net_eu_engine1_dispatch_cycles(cycle_id,request,result) VALUES(v_id,p_request,v_result);
 RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_dispatch_snapshot(),
 private.net_eu_engine1_dispatch_commit(jsonb,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
