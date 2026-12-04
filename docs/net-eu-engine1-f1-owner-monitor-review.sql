-- F1: owner-only, aggregate, read-only European control center.
-- Reuse the canonical owner predicate, no new grants on ledger tables,
-- execution functions, cron or source evidence. No activation or writes.
CREATE FUNCTION private.net_eu_engine1_owner_monitor()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE
 snap jsonb; s jsonb; p private.net_eu_engine1_periodic_policy%ROWTYPE;
 observed timestamptz; cutoff timestamptz; today date;
 alloc jsonb; jobs jsonb:=NULL; result jsonb;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT coalesce(private.is_platform_superadmin(),false)
 THEN RAISE EXCEPTION 'European discovery: platform owner required' USING ERRCODE='42501'; END IF;
 snap:=private.net_eu_engine1_dispatch_snapshot();
 IF snap->>'contract' IS DISTINCT FROM 'net-eu-dispatch-ledger-v1'
 OR jsonb_array_length(snap#>'{state,markets}') IS DISTINCT FROM 2
 THEN RAISE EXCEPTION 'European discovery: ledger unavailable'; END IF;
 s:=snap->'state';observed:=(snap->>'observed_at')::timestamptz;
 cutoff:=observed-interval '24 hours';
 today:=(observed AT TIME ZONE 'UTC')::date;
 SELECT * INTO STRICT p FROM private.net_eu_engine1_periodic_policy WHERE singleton;
 alloc:=private.net_eu_engine1_periodic_plan(snap,p.cycle_cap,observed);

 -- Only the exact canonical cron job. Never expose commands, usernames,
 -- raw return messages or other jobs. A missing extension/history is null,
 -- and an unexpected config is not represented as a healthy schedule.
 IF to_regclass('cron.job') IS NOT NULL AND to_regclass('cron.job_run_details') IS NOT NULL THEN
   SELECT jsonb_build_object(
      'state',CASE WHEN count(*)=0 THEN 'not_scheduled'
       WHEN count(*)<>1 OR NOT bool_and(j.jobname='net-eu-engine1-periodic-v1'
         AND j.schedule='*/15 * * * *' AND j.database=current_database()
         AND j.username='postgres' AND j.command=
         'SET lock_timeout = ''3s''; SET statement_timeout = ''45s''; SELECT private.net_eu_engine1_periodic_tick();')
       THEN 'configuration_conflict'
       WHEN bool_and(j.active) THEN 'scheduled' ELSE 'inactive' END,
      'failures_24h',CASE WHEN count(*)=1 AND bool_and(j.jobname='net-eu-engine1-periodic-v1'
         AND j.schedule='*/15 * * * *' AND j.database=current_database()
         AND j.username='postgres' AND j.command=
         'SET lock_timeout = ''3s''; SET statement_timeout = ''45s''; SELECT private.net_eu_engine1_periodic_tick();')
       THEN (SELECT count(*) FROM cron.job_run_details d
             WHERE d.jobid=min(j.jobid) AND d.database=current_database()
               AND d.username='postgres' AND d.command=
               'SET lock_timeout = ''3s''; SET statement_timeout = ''45s''; SELECT private.net_eu_engine1_periodic_tick();'
               AND d.start_time>=cutoff AND d.start_time<=observed AND d.status='failed') ELSE NULL END,
      'last_run_at',CASE WHEN count(*)=1 AND bool_and(j.jobname='net-eu-engine1-periodic-v1'
         AND j.schedule='*/15 * * * *' AND j.database=current_database()
         AND j.username='postgres' AND j.command=
         'SET lock_timeout = ''3s''; SET statement_timeout = ''45s''; SELECT private.net_eu_engine1_periodic_tick();')
       THEN (SELECT max(d.start_time) FROM cron.job_run_details d
             WHERE d.jobid=min(j.jobid) AND d.database=current_database() AND d.username='postgres'
               AND d.command='SET lock_timeout = ''3s''; SET statement_timeout = ''45s''; SELECT private.net_eu_engine1_periodic_tick();'
               AND d.start_time<=observed) ELSE NULL END)
   INTO jobs FROM cron.job j WHERE j.jobname='net-eu-engine1-periodic-v1' OR j.command LIKE '%net_eu_engine1_periodic_tick%';
 END IF;
 WITH markets AS MATERIALIZED (
   SELECT value AS m FROM jsonb_array_elements(s->'markets')
 ), receipts AS MATERIALIZED (
   SELECT 'RO'::text country,h.handed_off_at AS at FROM private.net_eu_engine1_ro_handoffs h
   WHERE h.handed_off_at>=(today-6)::timestamp AT TIME ZONE 'UTC' AND h.handed_off_at<=observed
   UNION ALL
   SELECT 'DE'::text,h.handed_off_at FROM private.net_eu_engine1_de_handoffs h
   WHERE h.handed_off_at>=(today-6)::timestamp AT TIME ZONE 'UTC' AND h.handed_off_at<=observed
 ), companies AS MATERIALIZED (
   SELECT country_code,count(*) AS total FROM public.network_companies
   WHERE publication_status='published' AND archived_at IS NULL GROUP BY country_code
 ), windows AS MATERIALIZED (
   SELECT country,count(*) AS windows,coalesce(sum(observed_count),0) AS observed_records,
     coalesce(sum(candidate_count),0) AS candidate_pointers
   FROM private.net_eu_engine1_windows WHERE committed_at>=cutoff AND committed_at<=observed GROUP BY country
 ), runs AS MATERIALIZED (
   SELECT started_at,completed_at,mode,status,allocation,delivered
   FROM private.net_eu_engine1_periodic_runs WHERE started_at<=observed
   ORDER BY started_at DESC,run_id DESC LIMIT 12
 )
 SELECT jsonb_build_object(
   'contract','net-eu-owner-monitor-v1','observed_at',observed,'scope','owner_aggregate_read_only',
   'network',jsonb_build_object('total_published',(SELECT coalesce(sum(total),0) FROM companies),
     'it_published',(SELECT coalesce(sum(total),0) FROM companies WHERE country_code='IT'),
     'other_published',(SELECT coalesce(sum(total),0) FROM companies WHERE country_code NOT IN ('IT','RO','DE') OR country_code IS NULL)),
   'periodic',jsonb_build_object(
     'state',CASE WHEN p.consecutive_errors>=p.max_consecutive_errors THEN 'circuit_open'
       WHEN NOT p.enabled THEN 'disabled' WHEN p.expires_at IS NULL OR p.expires_at<=observed THEN 'expired'
       ELSE p.mode END,
     'mode',p.mode,'expires_at',p.expires_at,'interval_seconds',p.min_interval_seconds,
     'cycle_cap',p.cycle_cap,'consecutive_errors',p.consecutive_errors,
     'max_consecutive_errors',p.max_consecutive_errors,'last_completed_at',p.last_completed_at,
     'global_route_remaining',(s#>>'{global_capacity,route_remaining}')::integer,
     'global_enabled',coalesce((s#>>'{global_capacity,enabled}')::boolean AND (s#>>'{global_capacity,expires_at}')::timestamptz>observed,false),
     'next_country',s->>'next_country','plan_total',alloc->'total'),
   'cron',jobs,
   'markets',coalesce((SELECT jsonb_agg(jsonb_build_object(
     'country',m->>'country','published',(SELECT coalesce(sum(total),0) FROM companies WHERE country_code=m->>'country'),
     'ready',(m->>'ready_count')::bigint,'held',(SELECT count(*) FROM private.net_eu_engine1_queue q WHERE q.country=m->>'country' AND q.state='held'),
     'backlog',(m->>'native_backlog')::bigint,'backlog_cap',(m->>'native_backlog_cap')::integer,
     'inflight',(m->>'inflight')::integer,'inflight_cap',(m->>'inflight_cap')::integer,
     'weight',(m->>'weight')::integer,'activation_ready',(m->>'activation_ready')::boolean,
     'route_active',coalesce((m->>'route_enabled')::boolean AND (m->>'route_expires_at')::timestamptz>observed,false),
     'handoff_active',coalesce((m->>'handoff_enabled')::boolean AND (m->>'handoff_expires_at')::timestamptz>observed,false),
     'native_active',coalesce((m->>'native_enabled')::boolean AND (m->>'native_expires_at')::timestamptz>observed,false),
     'route_remaining',(m->>'route_remaining')::integer,
     'handoff_remaining',(m->>'handoff_remaining')::integer,
     'shared_intake_remaining',(m->>'shared_intake_remaining')::integer,
     'crawl_remaining',(m->>'native_crawl_remaining')::integer,
     'plan_allocation',(alloc->'allocations'->>(m->>'country'))::integer,
     'handoffs_24h',(SELECT count(*) FROM receipts r WHERE r.country=m->>'country' AND r.at>=cutoff),
     'windows_24h',coalesce(w.windows,0),'observations_24h',coalesce(w.observed_records,0),
     'pointers_24h',coalesce(w.candidate_pointers,0),
     'crawl_attempts_24h',CASE m->>'country' WHEN 'RO' THEN
       (SELECT count(*) FROM private.net_ro_auto1_crawl_log l WHERE l.claimed_at>=cutoff AND l.claimed_at<=observed)
       ELSE (SELECT count(*) FROM private.net_de_review_attempts l WHERE l.claimed_at>=cutoff AND l.claimed_at<=observed) END
   ) ORDER BY m->>'country') FROM markets LEFT JOIN windows w ON w.country=m->>'country'),'[]'::jsonb),
   'history',coalesce((SELECT jsonb_agg(jsonb_build_object(
     'day',to_char(d,'YYYY-MM-DD'),
     'ro',(SELECT count(*) FROM receipts r WHERE r.country='RO' AND (r.at AT TIME ZONE 'UTC')::date=d::date),
     'de',(SELECT count(*) FROM receipts r WHERE r.country='DE' AND (r.at AT TIME ZONE 'UTC')::date=d::date)
   ) ORDER BY d) FROM generate_series((today-6)::timestamp,today::timestamp,interval '1 day') d),'[]'::jsonb),
   'runs',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'started_at',started_at,'completed_at',completed_at,'mode',mode,'status',status,
      'allocated_ro',(allocation->>'RO')::integer,'allocated_de',(allocation->>'DE')::integer,'delivered',delivered)
      ORDER BY started_at DESC) FROM runs),'[]'::jsonb),
   'runs_24h',(SELECT count(*) FROM private.net_eu_engine1_periodic_runs WHERE started_at>=cutoff AND started_at<=observed),
   'errors_24h',(SELECT count(*) FROM private.net_eu_engine1_periodic_runs WHERE started_at>=cutoff AND started_at<=observed AND status='error')
 ) INTO result;
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_owner_monitor() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.net_eu_engine1_owner_monitor() TO authenticated;

-- Existing owner guard inside private SECURITY DEFINER is mandatory even
-- for direct private calls. Public RPC is only an invoker wrapper.
CREATE FUNCTION public.net_eu_engine1_owner_monitor()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT private.net_eu_engine1_owner_monitor() $$;
REVOKE ALL ON FUNCTION public.net_eu_engine1_owner_monitor() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.net_eu_engine1_owner_monitor() TO authenticated;
