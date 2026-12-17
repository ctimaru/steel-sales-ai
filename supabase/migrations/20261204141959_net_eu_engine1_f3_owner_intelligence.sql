-- F3: source-backed operating intelligence, independent of EU activation.
-- No writes, new scheduler, provider credential, new ledger or policy change.
-- Optional native sources are NULL when their migrations are absent.
CREATE FUNCTION private.net_eu_engine1_owner_intelligence()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET timezone='UTC'
AS $$
DECLARE
 t timestamptz:=statement_timestamp(); b timestamptz:=t-interval '24 hours';
 d date:=(t AT TIME ZONE 'Europe/Rome')::date;
 day_start timestamptz:=d::timestamp AT TIME ZONE 'Europe/Rome';
 chart_start timestamptz:=(d-6)::timestamp AT TIME ZONE 'Europe/Rome';
 stock jsonb; iq jsonb; ir jsonb; iv jsonb; ip jsonb; rp jsonb; rv jsonb; rl jsonb; dv jsonb;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT coalesce(private.is_platform_superadmin(),false)
 THEN RAISE EXCEPTION 'EU intelligence: owner required' USING ERRCODE='42501'; END IF;

 SELECT jsonb_build_object('total',count(*),'IT',count(*) FILTER(WHERE country_code='IT'),
   'RO',count(*) FILTER(WHERE country_code='RO'),'DE',count(*) FILTER(WHERE country_code='DE'))
 INTO stock FROM public.network_companies WHERE publication_status='published' AND archived_at IS NULL;

 -- SEED1 stores a mutable per-domain last claim, NOT an immutable attempt log.
 -- Quota consumption mirrors the existing Rome-day SEED1 status contract.
 IF to_regclass('private.net_it_seed1_domains') IS NOT NULL
 AND to_regclass('private.net_it_seed1_index_sources') IS NOT NULL
 AND to_regclass('private.net_it_seed1_policy') IS NOT NULL THEN
   SELECT jsonb_build_object(
     'source','net_it_seed1_domains','waiting',x.waiting,'claimed',x.claimed,
     'last_claim_at',x.latest,'claimed_domains_24h',x.recent,'claimed_domains_today',x.today,
     'daily_cap',p.daily_crawl_cap,'policy_active',coalesce(p.enabled AND p.expires_at>t,false),
     'expires_at',p.expires_at,
     'enabled_sources',(SELECT count(*) FROM private.net_it_seed1_index_sources WHERE enabled),
     'last_harvest_at',(SELECT max(last_harvested_at) FROM private.net_it_seed1_index_sources WHERE last_harvested_at<=t))
   INTO iq FROM private.net_it_seed1_policy p
   CROSS JOIN LATERAL (SELECT count(*) FILTER(WHERE status='staged') waiting,
     count(*) FILTER(WHERE status='claimed') claimed,
     count(*) FILTER(WHERE claimed_at>=b AND claimed_at<=t) recent,
     count(*) FILTER(WHERE claimed_at>=day_start AND claimed_at<=t) today,
     max(claimed_at) FILTER(WHERE claimed_at<=t) latest FROM private.net_it_seed1_domains) x
   WHERE p.singleton;
 END IF;

 -- Only the actual SEED1 reference, never all Italian or tenant runs.
 IF to_regclass('public.network_company_discovery_runs') IS NOT NULL THEN
   WITH recent AS MATERIALIZED (
     SELECT status,candidate_count,skipped_count,error_count,exact_match_count,started_at,completed_at
     FROM public.network_company_discovery_runs
     WHERE country_code='IT' AND source_type='other' AND source_reference='net-it-seed1'
       AND completed_at>=b AND completed_at<=t
   )
   SELECT jsonb_build_object('source','net_it_seed1_runs',
     'finished_runs_24h',count(*),'completed_runs_24h',count(*) FILTER(WHERE status='completed'),
     'other_finished_runs_24h',count(*) FILTER(WHERE status IS DISTINCT FROM 'completed'),
     'candidates_24h',CASE WHEN count(candidate_count)=count(*) THEN coalesce(sum(candidate_count),0) ELSE NULL END,
     'skipped_24h',CASE WHEN count(skipped_count)=count(*) THEN coalesce(sum(skipped_count),0) ELSE NULL END,
     'errors_24h',CASE WHEN count(error_count)=count(*) THEN coalesce(sum(error_count),0) ELSE NULL END,
     'exact_matches_24h',CASE WHEN count(exact_match_count)=count(*) THEN coalesce(sum(exact_match_count),0) ELSE NULL END,
     'duration_samples_24h',count(*) FILTER(WHERE status='completed' AND started_at IS NOT NULL AND completed_at>=started_at),
     'median_seconds_24h',round((percentile_cont(0.5) WITHIN GROUP(ORDER BY extract(epoch FROM completed_at-started_at))
        FILTER(WHERE status='completed' AND started_at IS NOT NULL AND completed_at>=started_at))::numeric)::bigint,
     'last_finished_at',(SELECT max(completed_at) FROM public.network_company_discovery_runs
       WHERE country_code='IT' AND source_type='other' AND source_reference='net-it-seed1' AND completed_at<=t))
   INTO ir FROM recent;
 END IF;

 IF to_regclass('private.net_it_auto2_evidence') IS NOT NULL THEN
   SELECT jsonb_build_object('source','net_it_auto2_evidence',
     'reviews_24h',count(*),'supported_24h',count(*) FILTER(WHERE verdict='identity_supported'),
     'needs_human_24h',count(*) FILTER(WHERE verdict='needs_human'),
     'blocked_24h',count(*) FILTER(WHERE verdict='blocked'),
     'last_review_at',(SELECT max(reviewed_at) FROM private.net_it_auto2_evidence WHERE reviewed_at<=t))
   INTO iv FROM private.net_it_auto2_evidence WHERE reviewed_at>=b AND reviewed_at<=t;
 END IF;

 -- Distinct company IDs in publication receipts, not newly created profiles.
 -- Do not count manual activity or treat current stock as historical flow.
 IF to_regclass('private.net_it_auto1_publications') IS NOT NULL
 AND to_regclass('private.net_it_auto3_publications') IS NOT NULL
 AND to_regclass('private.net_it_auto3_policy') IS NOT NULL THEN
   WITH receipts AS MATERIALIZED (
     SELECT company_id,published_at,'AUTO1'::text kind FROM private.net_it_auto1_publications
       WHERE published_at>=least(chart_start,b) AND published_at<=t
     UNION ALL SELECT company_id,published_at,'AUTO3'::text FROM private.net_it_auto3_publications
       WHERE published_at>=least(chart_start,b) AND published_at<=t
   ), counts AS (
     SELECT count(DISTINCT company_id) FILTER(WHERE published_at>=b) n,
       count(DISTINCT company_id) FILTER(WHERE published_at>=b AND kind='AUTO1') auto1,
       count(DISTINCT company_id) FILTER(WHERE published_at>=b AND kind='AUTO3') auto3,
       count(*) FILTER(WHERE published_at>=day_start AND kind='AUTO3') today_auto3
     FROM receipts
   )
   SELECT jsonb_build_object('source','net_it_auto1_auto3_receipts','companies_24h',x.n,
     'auto1_24h',x.auto1,'auto3_24h',x.auto3,'auto3_today_receipts',x.today_auto3,
     'auto3_daily_cap',p.daily_cap,'auto3_policy_active',coalesce(p.enabled AND p.expires_at>t,false),
     'auto3_expires_at',p.expires_at,
     'last_publication_at',greatest(
       (SELECT max(published_at) FROM private.net_it_auto1_publications WHERE published_at<=t),
       (SELECT max(published_at) FROM private.net_it_auto3_publications WHERE published_at<=t)),
     'history',(SELECT jsonb_agg(jsonb_build_object('day',g.day::date,
       'companies',(SELECT count(DISTINCT company_id) FROM receipts r
         WHERE (r.published_at AT TIME ZONE 'Europe/Rome')::date=g.day::date)) ORDER BY g.day)
       FROM generate_series((d-6)::timestamp,d::timestamp,interval '1 day') g(day)))
   INTO ip FROM counts x CROSS JOIN private.net_it_auto3_policy p WHERE p.singleton;
 END IF;

 -- Legacy RO evidence is a current seed register, NOT an attempt history.
 IF to_regclass('private.net_ro1_domain_verification_evidence') IS NOT NULL THEN
   SELECT jsonb_build_object('source','net_ro_legacy_evidence',
     'records_24h',count(*),'supported_24h',count(*) FILTER(WHERE verdict='evidence_supported_pending_gates'),
     'last_checked_at',(SELECT max(checked_at) FROM private.net_ro1_domain_verification_evidence WHERE checked_at<=t))
   INTO rl FROM private.net_ro1_domain_verification_evidence WHERE checked_at>=b AND checked_at<=t;
 END IF;

 IF to_regclass('private.network_ro14c_publication_links') IS NOT NULL THEN
   WITH receipts AS MATERIALIZED (
     SELECT company_id,published_at FROM private.network_ro14c_publication_links
     WHERE published_at>=least(chart_start,b) AND published_at<=t
   )
   SELECT jsonb_build_object('source','net_ro_publication_links',
     'companies_24h',(SELECT count(DISTINCT company_id) FROM receipts WHERE published_at>=b),
     'last_publication_at',(SELECT max(published_at) FROM private.network_ro14c_publication_links WHERE published_at<=t),
     'history',(SELECT jsonb_agg(jsonb_build_object('day',g.day::date,
       'companies',(SELECT count(DISTINCT company_id) FROM receipts r
         WHERE (r.published_at AT TIME ZONE 'Europe/Rome')::date=g.day::date)) ORDER BY g.day)
       FROM generate_series((d-6)::timestamp,d::timestamp,interval '1 day') g(day)))
   INTO rp;
 END IF;

 -- Claim and settlement windows deliberately differ: an attempt started
 -- yesterday may finish today. Supported is not publication authorization.
 IF to_regclass('private.net_ro_auto1_crawl_log') IS NOT NULL
 AND to_regclass('private.net_ro_auto1_policy') IS NOT NULL THEN
   WITH recent AS MATERIALIZED (
     SELECT claimed_at,finished_at,outcome FROM private.net_ro_auto1_crawl_log
     WHERE (claimed_at>=b AND claimed_at<=t) OR (finished_at>=b AND finished_at<=t)
   ), counts AS (
     SELECT count(*) FILTER(WHERE claimed_at>=b AND claimed_at<=t) claimed,
       count(*) FILTER(WHERE finished_at>=b AND finished_at<=t) finished,
       count(*) FILTER(WHERE finished_at>=b AND finished_at<=t AND outcome='supported') supported,
       count(*) FILTER(WHERE finished_at>=b AND finished_at<=t AND outcome IN ('source_unreachable','lease_expired')) failures,
       count(*) FILTER(WHERE finished_at>=b AND finished_at<=t AND finished_at>=claimed_at) samples,
       round((percentile_cont(0.5) WITHIN GROUP(ORDER BY extract(epoch FROM finished_at-claimed_at))
         FILTER(WHERE finished_at>=b AND finished_at<=t AND finished_at>=claimed_at))::numeric)::bigint median_seconds
     FROM recent
   )
   SELECT jsonb_build_object('source','net_ro_auto1_attempts','claimed_24h',x.claimed,
     'finished_24h',x.finished,'supported_24h',x.supported,'failures_24h',x.failures,
     'duration_samples_24h',x.samples,'median_seconds_24h',x.median_seconds,
     'last_claim_at',(SELECT max(claimed_at) FROM private.net_ro_auto1_crawl_log WHERE claimed_at<=t),
     'last_finished_at',(SELECT max(finished_at) FROM private.net_ro_auto1_crawl_log WHERE finished_at<=t),
     'policy_active',coalesce(p.enabled AND p.valid_until>t,false),'expires_at',p.valid_until,'daily_cap',p.daily_crawl_cap)
   INTO rv FROM counts x CROSS JOIN private.net_ro_auto1_policy p WHERE p.singleton;
 END IF;

 IF to_regclass('private.net_de_review_attempts') IS NOT NULL
 AND to_regclass('private.net_de_cycle_policy') IS NOT NULL THEN
   WITH recent AS MATERIALIZED (
     SELECT claimed_at,finished_at,outcome FROM private.net_de_review_attempts
     WHERE (claimed_at>=b AND claimed_at<=t) OR (finished_at>=b AND finished_at<=t)
   ), counts AS (
     SELECT count(*) FILTER(WHERE claimed_at>=b AND claimed_at<=t) claimed,
       count(*) FILTER(WHERE finished_at>=b AND finished_at<=t) finished,
       count(*) FILTER(WHERE finished_at>=b AND finished_at<=t AND outcome='supported') supported,
       count(*) FILTER(WHERE finished_at>=b AND finished_at<=t AND outcome IN ('source_unreachable','lease_expired')) failures,
       count(*) FILTER(WHERE finished_at>=b AND finished_at<=t AND finished_at>=claimed_at) samples,
       round((percentile_cont(0.5) WITHIN GROUP(ORDER BY extract(epoch FROM finished_at-claimed_at))
         FILTER(WHERE finished_at>=b AND finished_at<=t AND finished_at>=claimed_at))::numeric)::bigint median_seconds
     FROM recent
   )
   SELECT jsonb_build_object('source','net_de_auto1_attempts','claimed_24h',x.claimed,
     'finished_24h',x.finished,'supported_24h',x.supported,'failures_24h',x.failures,
     'duration_samples_24h',x.samples,'median_seconds_24h',x.median_seconds,
     'last_claim_at',(SELECT max(claimed_at) FROM private.net_de_review_attempts WHERE claimed_at<=t),
     'last_finished_at',(SELECT max(finished_at) FROM private.net_de_review_attempts WHERE finished_at<=t),
     'policy_active',coalesce(p.enabled AND p.authorized_until>t,false),'expires_at',p.authorized_until,'daily_cap',p.daily_cap)
   INTO dv FROM counts x CROSS JOIN private.net_de_cycle_policy p WHERE p.singleton;
 END IF;

 RETURN jsonb_build_object('contract','net-eu-owner-intelligence-v1','observed_at',t,
   'day_timezone','Europe/Rome','stock',stock,
   'italy',jsonb_build_object('queue',iq,'runs',ir,'reviews',iv,'publications',ip),
   'romania',jsonb_build_object('native',rv,'legacy_evidence',rl,'publications',rp),
   'germany',jsonb_build_object('native',dv,'publications',NULL),
   -- No authoritative provider billing or live runtime feed in the schema.
   -- Existing estimated_cost_usd is NOT a billed cost. Do not infer it.
   'provider_runtime',NULL,'billed_cost',NULL);
END;
$$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_owner_intelligence() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.net_eu_engine1_owner_intelligence() TO authenticated;
CREATE FUNCTION public.net_eu_engine1_owner_intelligence()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT private.net_eu_engine1_owner_intelligence() $$;
REVOKE ALL ON FUNCTION public.net_eu_engine1_owner_intelligence() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.net_eu_engine1_owner_intelligence() TO authenticated;
