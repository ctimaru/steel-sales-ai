-- E3: periodic dispatch on existing pg_cron, no new crawler/runtime.
-- Installing this migration DOES NOT register a job or enable any policy.
-- An operator must verify staging, performance and runtime readiness before
-- enabling a bounded, expiring shadow or live cadence.
CREATE TABLE private.net_eu_engine1_periodic_policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 mode text NOT NULL DEFAULT 'shadow' CHECK(mode IN ('shadow','live')),
 expires_at timestamptz,
 min_interval_seconds integer NOT NULL DEFAULT 900 CHECK(min_interval_seconds BETWEEN 900 AND 3600),
 cycle_cap integer NOT NULL DEFAULT 6 CHECK(cycle_cap BETWEEN 1 AND 100),
 max_consecutive_errors integer NOT NULL DEFAULT 3 CHECK(max_consecutive_errors BETWEEN 1 AND 5),
 consecutive_errors integer NOT NULL DEFAULT 0 CHECK(consecutive_errors>=0),
 last_started_at timestamptz,
 last_completed_at timestamptz,
 CHECK(NOT enabled OR expires_at IS NOT NULL)
);
INSERT INTO private.net_eu_engine1_periodic_policy DEFAULT VALUES;

CREATE TABLE private.net_eu_engine1_periodic_runs (
 run_id uuid PRIMARY KEY,
 started_at timestamptz NOT NULL,
 completed_at timestamptz NOT NULL,
 mode text NOT NULL CHECK(mode IN ('shadow','live')),
 status text NOT NULL CHECK(status IN ('shadow','no_capacity','settled','error')),
 allocation jsonb NOT NULL CHECK(jsonb_typeof(allocation)='object'),
 delivered integer NOT NULL DEFAULT 0 CHECK(delivered BETWEEN 0 AND 100),
 cycle_id uuid UNIQUE REFERENCES private.net_eu_engine1_dispatch_cycles(cycle_id),
 error_code text CHECK(error_code ~ '^[0-9A-Z]{5}$'),
 CHECK(completed_at>=started_at),
 CHECK((status='settled')=(cycle_id IS NOT NULL)),
 CHECK((status='error')=(error_code IS NOT NULL)),
 CHECK(status='settled' OR delivered=0)
);
CREATE INDEX net_eu_engine1_periodic_runs_started_idx ON private.net_eu_engine1_periodic_runs(started_at);
ALTER TABLE private.net_eu_engine1_periodic_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_periodic_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_eu_engine1_periodic_policy,private.net_eu_engine1_periodic_runs
 FROM PUBLIC,anon,authenticated,service_role;

-- SQL equivalent of the accepted E1 allocation kernel so the existing
-- database scheduler can run without a privileged external credential.
-- Pure function: no database reads/writes. Tests compare against Python E1
-- over a bounded grid. E2 independently rechecks ALL authoritative ceilings.
CREATE FUNCTION private.net_eu_engine1_periodic_plan(p_snapshot jsonb,p_cap integer,p_as_of timestamptz)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path=''
AS $$
DECLARE
 s jsonb; g jsonb; m jsonb; obs timestamptz; c text; cursor_name text;
 ro_cap integer:=0; de_cap integer:=0; ro_n integer:=0; de_n integer:=0;
 ro_weight integer:=1; de_weight integer:=1; cap integer; budget integer:=0;
 weight_value integer; n integer;
BEGIN
 IF p_cap IS NULL OR p_cap NOT BETWEEN 1 AND 100 OR p_as_of IS NULL
 OR p_snapshot->>'contract' IS DISTINCT FROM 'net-eu-dispatch-ledger-v1'
 OR jsonb_typeof(p_snapshot->'state') IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'EU periodic: invalid snapshot contract'; END IF;
 s:=p_snapshot->'state';g:=s->'global_capacity';obs:=(p_snapshot->>'observed_at')::timestamptz;
 cursor_name:=s->>'next_country';
 IF cursor_name IS NULL OR cursor_name NOT IN ('RO','DE')
    OR jsonb_array_length(s->'markets') IS DISTINCT FROM 2
    OR (SELECT count(DISTINCT value->>'country') FROM jsonb_array_elements(s->'markets'))<>2
    OR EXISTS(SELECT 1 FROM jsonb_array_elements(s->'markets') WHERE value->>'country' IS NULL OR value->>'country' NOT IN ('RO','DE'))
    OR (s->>'cycle_limit')::integer NOT BETWEEN 1 AND 100
 THEN RAISE EXCEPTION 'EU periodic: invalid market contract'; END IF;
 IF coalesce(obs<=p_as_of AND obs>=p_as_of-interval '5 minutes'
   AND (g->>'enabled')::boolean AND (g->>'expires_at')::timestamptz>p_as_of
   AND (g->>'route_remaining')::integer BETWEEN 0 AND 5000,false)
 THEN budget:=least(p_cap,(s->>'cycle_limit')::integer,(g->>'route_remaining')::integer); END IF;
 FOR m IN SELECT value FROM jsonb_array_elements(s->'markets') LOOP
   c:=m->>'country';cap:=0;weight_value:=(m->>'weight')::integer;
   IF coalesce((m->>'activation_ready')::boolean
      AND (m->>'readiness_verified_at')::timestamptz<=p_as_of
      AND (m->>'readiness_verified_until')::timestamptz>p_as_of
      AND (m->>'route_enabled')::boolean AND (m->>'route_expires_at')::timestamptz>p_as_of
      AND (m->>'handoff_enabled')::boolean AND (m->>'handoff_expires_at')::timestamptz>p_as_of
      AND (m->>'native_enabled')::boolean AND (m->>'native_expires_at')::timestamptz>p_as_of
      AND weight_value BETWEEN 1 AND 3
      AND (m->>'ready_count')::bigint BETWEEN 0 AND 10000000
      AND (m->>'native_backlog')::bigint BETWEEN 0 AND 10000000
      AND (m->>'native_backlog_cap')::integer BETWEEN 0 AND CASE c WHEN 'RO' THEN 500 ELSE 10000 END
      AND (m->>'inflight')::integer BETWEEN 0 AND 100000
      AND (m->>'inflight_cap')::integer BETWEEN 0 AND 100
      AND (m->>'route_remaining')::integer BETWEEN 0 AND 5000
      AND (m->>'handoff_remaining')::integer BETWEEN 0 AND 5000
      AND (m->>'shared_intake_remaining')::integer BETWEEN 0 AND 5000
      AND (m->>'native_crawl_remaining')::integer BETWEEN 0 AND 5000,false)
   THEN
     cap:=least(50,(m->>'ready_count')::bigint,(m->>'route_remaining')::integer,
      (m->>'handoff_remaining')::integer,(m->>'shared_intake_remaining')::integer,
      (m->>'native_crawl_remaining')::integer,
      greatest(0,(m->>'native_backlog_cap')::bigint-(m->>'native_backlog')::bigint),
      greatest(0,(m->>'inflight_cap')::integer-(m->>'inflight')::integer));
   END IF;
   IF c='RO' THEN ro_cap:=cap;ro_weight:=coalesce(weight_value,1);
   ELSE de_cap:=cap;de_weight:=coalesce(weight_value,1);END IF;
 END LOOP;
 -- Exact integer cross-products implement Fraction(allocated,weight).
 -- Fixed tie order for a cycle, rotate the stored cursor AFTER last choice.
 FOR n IN 1..budget LOOP
   EXIT WHEN ro_n>=ro_cap AND de_n>=de_cap;
   IF ro_n<ro_cap AND (de_n>=de_cap OR ro_n*de_weight<de_n*ro_weight
      OR (ro_n*de_weight=de_n*ro_weight AND s->>'next_country'='RO'))
   THEN ro_n:=ro_n+1;cursor_name:='DE';
   ELSE de_n:=de_n+1;cursor_name:='RO'; END IF;
 END LOOP;
 RETURN jsonb_build_object('allocations',jsonb_build_object('RO',ro_n,'DE',de_n),
  'next_country',cursor_name,'total',ro_n+de_n,'execution_allowed',false);
END;
$$;

CREATE FUNCTION private.net_eu_engine1_periodic_tick()
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE
 cfg private.net_eu_engine1_periodic_policy%ROWTYPE;
 started timestamptz; ended timestamptz; snap jsonb; plan jsonb;
 req jsonb; result jsonb; id uuid; cycle uuid; status_name text;
 err text; delivered integer:=0; count_errors integer;
BEGIN
 IF current_setting('transaction_isolation') IS DISTINCT FROM 'read committed'
 THEN RAISE EXCEPTION 'EU periodic: READ COMMITTED required' USING ERRCODE='25001'; END IF;
 -- Non-blocking global single-flight, even if a duplicate cron invokes us.
 IF NOT pg_try_advisory_xact_lock(hashtextextended('net-eu-engine1-periodic',0))
 THEN RETURN jsonb_build_object('status','busy','published',0); END IF;
 SELECT * INTO STRICT cfg FROM private.net_eu_engine1_periodic_policy WHERE singleton FOR UPDATE;
 started:=clock_timestamp();
 IF NOT cfg.enabled OR cfg.expires_at IS NULL OR cfg.expires_at<=started
 THEN RETURN jsonb_build_object('status','disabled','published',0); END IF;
 IF cfg.consecutive_errors>=cfg.max_consecutive_errors
 THEN RETURN jsonb_build_object('status','circuit_open','published',0); END IF;
 IF cfg.last_started_at IS NOT NULL AND cfg.last_started_at+make_interval(secs=>cfg.min_interval_seconds)>started
 THEN RETURN jsonb_build_object('status','too_soon','published',0); END IF;
 id:=gen_random_uuid();plan:='{"allocations":{"RO":0,"DE":0},"total":0}'::jsonb;
 -- Failure rolls back all nested E2 writes. Only a sanitized SQLSTATE,
 -- bounded aggregate and timestamp are kept for the future Control Center.
 BEGIN
   snap:=private.net_eu_engine1_dispatch_snapshot();
   plan:=private.net_eu_engine1_periodic_plan(snap,cfg.cycle_cap,clock_timestamp());
   IF cfg.mode='shadow' THEN status_name:='shadow';
   ELSIF (plan->>'total')::integer=0 THEN status_name:='no_capacity';
   ELSE
     IF clock_timestamp()>=cfg.expires_at THEN RAISE EXCEPTION 'EU periodic: policy expired'; END IF;
     req:=jsonb_build_object('contract','net-eu-dispatch-request-v1','cycle_id',id,
       'observed_at',snap->'observed_at','fingerprint',snap->'fingerprint',
       'allocations',plan->'allocations','next_country',plan->'next_country');
     result:=private.net_eu_engine1_dispatch_commit(req,true);
     IF result->>'status' IS DISTINCT FROM 'settled' OR result->'published' IS DISTINCT FROM '0'::jsonb
       OR clock_timestamp()>=cfg.expires_at THEN RAISE EXCEPTION 'EU periodic: invalid or expired settlement'; END IF;
     delivered:=(result->>'delivered')::integer;cycle:=id;status_name:='settled';
   END IF;
 EXCEPTION WHEN OTHERS THEN
   GET STACKED DIAGNOSTICS err=RETURNED_SQLSTATE;
   status_name:='error';delivered:=0;cycle:=NULL;
 END;
 ended:=clock_timestamp();
 count_errors:=CASE status_name WHEN 'error' THEN cfg.consecutive_errors+1 ELSE 0 END;
 INSERT INTO private.net_eu_engine1_periodic_runs(run_id,started_at,completed_at,mode,status,allocation,delivered,cycle_id,error_code)
 VALUES(id,started,ended,cfg.mode,status_name,plan->'allocations',delivered,cycle,err);
 UPDATE private.net_eu_engine1_periodic_policy SET last_started_at=started,last_completed_at=ended,
   consecutive_errors=count_errors,enabled=enabled AND count_errors<max_consecutive_errors WHERE singleton;
 RETURN jsonb_build_object('status',status_name,'run_id',id,'mode',cfg.mode,
   'allocated',plan->'total','delivered',delivered,'published',0,
   'circuit_open',count_errors>=cfg.max_consecutive_errors);
END;
$$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_periodic_plan(jsonb,integer,timestamptz),
 private.net_eu_engine1_periodic_tick() FROM PUBLIC,anon,authenticated,service_role;

-- Explicit operator-only cron registration. No migration-side activation.
-- Exactly one canonical name, command, database and owner. Unexpected
-- configuration is a hard stop, not an overwrite of an unrelated job.
CREATE FUNCTION private.net_eu_engine1_periodic_cron(p_action text,p_commit boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE j record; count_jobs integer; jid bigint; cfg private.net_eu_engine1_periodic_policy%ROWTYPE;
 name constant text:='net-eu-engine1-periodic-v1';
 command_text constant text:='SET lock_timeout = ''3s''; SET statement_timeout = ''45s''; SELECT private.net_eu_engine1_periodic_tick();';
 schedule_text constant text:='*/15 * * * *';
BEGIN
 IF current_user<>'postgres' OR p_action IS NULL OR p_action NOT IN ('plan','schedule','unschedule')
 THEN RAISE EXCEPTION 'EU cron: maintenance owner and valid action required' USING ERRCODE='42501'; END IF;
 IF to_regclass('cron.job') IS NULL OR to_regprocedure('cron.schedule(text,text,text)') IS NULL
   OR to_regprocedure('cron.unschedule(bigint)') IS NULL THEN RAISE EXCEPTION 'EU cron: existing pg_cron required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('net-eu-engine1-periodic',0));
 SELECT * INTO STRICT cfg FROM private.net_eu_engine1_periodic_policy WHERE singleton FOR UPDATE;
 SELECT count(*) INTO count_jobs FROM cron.job WHERE jobname=name OR command LIKE '%net_eu_engine1_periodic_tick%';
 IF count_jobs>1 THEN RAISE EXCEPTION 'EU cron: duplicate job'; END IF;
 IF count_jobs=1 THEN
   SELECT jobid,jobname,schedule,command,database,username,active INTO STRICT j FROM cron.job
     WHERE jobname=name OR command LIKE '%net_eu_engine1_periodic_tick%';
   IF j.jobname IS DISTINCT FROM name OR j.command IS DISTINCT FROM command_text OR j.schedule IS DISTINCT FROM schedule_text
     OR j.database IS DISTINCT FROM current_database() OR j.username IS DISTINCT FROM current_user
   THEN RAISE EXCEPTION 'EU cron: unexpected existing configuration'; END IF;
 END IF;
 IF p_action='plan' THEN
   RETURN jsonb_build_object('status','plan','job_count',count_jobs,'schedule',schedule_text,
     'periodic_enabled',cfg.enabled,'mode',cfg.mode,'published',0);
 END IF;
 IF p_commit IS DISTINCT FROM true THEN RAISE EXCEPTION 'EU cron: explicit commit required'; END IF;
 IF p_action='schedule' THEN
   IF NOT cfg.enabled OR cfg.expires_at IS NULL OR cfg.expires_at<=clock_timestamp()
     OR cfg.consecutive_errors>=cfg.max_consecutive_errors THEN RAISE EXCEPTION 'EU cron: inactive periodic policy'; END IF;
   IF count_jobs=1 THEN
     IF NOT j.active THEN RAISE EXCEPTION 'EU cron: existing job inactive; inspect before resume'; END IF;
     RETURN jsonb_build_object('status','already_scheduled','job_id',j.jobid,'published',0);
   END IF;
   jid:=cron.schedule(name,schedule_text,command_text);
   RETURN jsonb_build_object('status','scheduled','job_id',jid,'published',0);
 END IF;
 IF count_jobs=0 THEN RETURN jsonb_build_object('status','not_scheduled','published',0); END IF;
 IF cron.unschedule(j.jobid) IS DISTINCT FROM true THEN RAISE EXCEPTION 'EU cron: unschedule failed'; END IF;
 RETURN jsonb_build_object('status','unscheduled','published',0);
END;
$$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_periodic_cron(text,boolean) FROM PUBLIC,anon,authenticated,service_role;
