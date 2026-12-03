-- NETWORK-GEO4.C1 | REVIEW CANDIDATE ONLY; NOT A MIGRATION.
-- Run only inside the isolated rollback harness. No hosted apply, no schedule
-- change and no increase of the currently authorized operating cap.
-- A future migration must be reviewed, versioned via the authorized CLI,
-- staged with the claim worker paused/drained, then reconciled with history.
DO $geo4_guard$
BEGIN
 IF current_setting('sss.geo4_candidate_only',true) IS DISTINCT FROM 'local-review'
 THEN RAISE EXCEPTION 'GEO4.C1 requires an explicit local rollback review'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(810021,20267);
 IF NOT EXISTS (
   SELECT 1 FROM pg_proc p
   WHERE p.oid='public.net_geo3b_contact_claim(integer)'::regprocedure
     AND md5(p.prosrc)='bad44427487ede51054d345885ee0e0b'
     AND p.prosecdef AND p.proconfig=ARRAY['search_path=""']
     AND NOT has_function_privilege('anon',p.oid,'execute')
     AND NOT has_function_privilege('authenticated',p.oid,'execute')
     AND has_function_privilege('service_role',p.oid,'execute')
 ) THEN RAISE EXCEPTION 'GEO4.C1: source claim contract changed; stop for review'; END IF;
 IF NOT EXISTS (
   SELECT 1 FROM pg_constraint c
   WHERE c.conrelid='private.net_geo3b_backfill_policy'::regclass
     AND c.conname='net_geo3b_backfill_policy_daily_claim_cap_check'
     AND pg_get_constraintdef(c.oid)='CHECK (((daily_claim_cap >= 0) AND (daily_claim_cap <= 480)))'
 ) THEN RAISE EXCEPTION 'GEO4.C1: source budget contract changed; stop for review'; END IF;
 IF EXISTS (SELECT 1 FROM private.net_geo3b_contact_research
            WHERE claimed_at>clock_timestamp())
 THEN RAISE EXCEPTION 'GEO4.C1: future claim timestamps require reconciliation'; END IF;
 IF EXISTS (SELECT 1 FROM private.net_geo3b_contact_research
            WHERE status='claimed' AND claimed_at>=clock_timestamp()-interval '2 hours')
 THEN RAISE EXCEPTION 'GEO4.C1: drain fresh geographic leases before cutover'; END IF;
END
$geo4_guard$;

CREATE TABLE private.net_geo4_claim_attempts (
 claim_token uuid PRIMARY KEY,
 company_id uuid NOT NULL,
 claimed_at timestamptz NOT NULL,
 claim_day date NOT NULL CHECK (claim_day=(claimed_at AT TIME ZONE 'Europe/Rome')::date),
 charged_attempts smallint NOT NULL DEFAULT 1 CHECK(charged_attempts BETWEEN 1 AND 3),
 cutover_upper_bound boolean NOT NULL DEFAULT false,
 CHECK(cutover_upper_bound OR charged_attempts=1)
);
CREATE INDEX net_geo4_claim_attempts_day ON private.net_geo4_claim_attempts(claim_day);
ALTER TABLE private.net_geo4_claim_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_geo4_claim_attempts FROM PUBLIC,anon,authenticated,service_role;

-- Historical rows contain only the latest lease. Exact previous attempts
-- cannot be reconstructed. Charge the lifetime attempt_count for rows whose
-- latest claim is on the cutover day, a conservative upper bound that cannot
-- undercount same-day retries. From the next day, the ledger counts exactly.
-- Keep company UUID as historical provenance even if a company is archived.
INSERT INTO private.net_geo4_claim_attempts(
 claim_token,company_id,claimed_at,claim_day,charged_attempts,cutover_upper_bound
)
SELECT claim_token,company_id,claimed_at,(claimed_at AT TIME ZONE 'Europe/Rome')::date,
       greatest(1,attempt_count),true
FROM private.net_geo3b_contact_research
WHERE (claimed_at AT TIME ZONE 'Europe/Rome')::date
      =(statement_timestamp() AT TIME ZONE 'Europe/Rome')::date;

-- Change only the permitted maximum, not the live policy row.
ALTER TABLE private.net_geo3b_backfill_policy
 DROP CONSTRAINT net_geo3b_backfill_policy_daily_claim_cap_check,
 ADD CONSTRAINT net_geo3b_backfill_policy_daily_claim_cap_check
 CHECK(daily_claim_cap BETWEEN 0 AND 1000);

CREATE OR REPLACE FUNCTION public.net_geo3b_contact_claim(
 p_max integer DEFAULT 20
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $geo3b_claim$
DECLARE
 v_policy private.net_geo3b_backfill_policy%rowtype;
 v_today integer;
 v_remaining integer;
 v_claimed_at timestamptz;
 v_claim_day date;
 v_token uuid;
 v_row record;
 v_items jsonb := '[]'::jsonb;
BEGIN
 IF coalesce(auth.jwt()->>'role','') <> 'service_role'
   OR auth.uid() IS NOT NULL THEN
   RAISE EXCEPTION 'Backend service role required, without a user JWT'
     USING ERRCODE='42501';
 END IF;
 IF p_max IS NULL OR p_max NOT BETWEEN 1 AND 20 THEN
   RAISE EXCEPTION 'GEO3B accepts 1 to 20 sites per run' USING ERRCODE='22023';
 END IF;
 -- The ledger read must observe committed charges after the advisory lock.
 -- PostgREST uses READ COMMITTED; reject stale-snapshot transactions rather
 -- than allow a caller to exhaust the daily cap against an older snapshot.
 IF current_setting('transaction_isolation') <> 'read committed' THEN
   RAISE EXCEPTION 'GEO4 claim requires read committed isolation' USING ERRCODE='25001';
 END IF;
 -- Explicit owner policy, kill switch and serialized daily crawl ceiling.
 PERFORM pg_catalog.pg_advisory_xact_lock(810021,20267);
 SELECT * INTO v_policy FROM private.net_geo3b_backfill_policy
 WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT v_policy.enabled THEN
   RETURN jsonb_build_object('contract','net-geo3b-contact-claim-v1',
     'status','policy_disabled','items','[]'::jsonb,'published',0);
 END IF;
 v_claimed_at := clock_timestamp();
 v_claim_day := (v_claimed_at AT TIME ZONE 'Europe/Rome')::date;
 SELECT coalesce(sum(charged_attempts),0)::integer INTO v_today
 FROM private.net_geo4_claim_attempts
 WHERE claim_day=v_claim_day;
 v_remaining := least(p_max,greatest(0,v_policy.daily_claim_cap-v_today));
 IF v_remaining=0 THEN
   RETURN jsonb_build_object('contract','net-geo3b-contact-claim-v1',
     'status','daily_limit_reached','items','[]'::jsonb,'published',0);
 END IF;

 FOR v_row IN
   SELECT n.id company_id,n.legal_name,n.website_domain,n.website_url
   FROM public.network_companies n
   JOIN LATERAL (
     SELECT c.id
     FROM public.network_company_discovery_candidates c
     JOIN private.net_it_auto3_publications a
       ON a.company_id=n.id AND a.candidate_id=c.id
     JOIN private.net_it_auto2_evidence proof
       ON proof.id=a.evidence_id AND proof.candidate_id=c.id
          AND proof.source_run_id=c.run_id
     WHERE c.promoted_company_id=n.id AND c.country_code='IT'
       AND c.review_status='published'
       AND c.canonical_domain=lower(btrim(n.website_domain))
       AND c.personal_data_detected IS NOT TRUE
       AND cardinality(coalesce(c.personal_data_fields,'{}'::text[]))=0
       AND c.match_company_id IS NULL AND c.match_signals='[]'::jsonb
       AND a.actor_type='delegated_agent'
       AND a.policy='first_party_minimal_facts_only_v1'
       AND proof.reviewer_version='net-it-auto2-firstparty-v4'
       AND proof.verdict='identity_supported'
       AND proof.matched_company_name IS TRUE
       AND proof.identity_confidence>=0.94
       AND proof.observed_domain=lower(btrim(n.website_domain))
       AND proof.page_evidence_hash ~ '^[a-f0-9]{64}$'
       AND proof.source_rights_state='unknown'
       AND proof.reviewed_at>=now()-interval '30 days'
     ORDER BY c.created_at DESC,c.id DESC
     LIMIT 1
   ) approved ON true
   LEFT JOIN private.net_geo3b_contact_research prior ON prior.company_id=n.id
   WHERE n.country_code='IT' AND n.publication_status='published'
     AND n.archived_at IS NULL AND n.claimed_status='unclaimed'
     AND n.verification_status='unverified'
     AND n.website_url ~* '^https://'
     AND lower(regexp_replace(
         split_part(split_part(n.website_url,'/',3),':',1),'^www[.]',''
       ))=lower(btrim(n.website_domain))
     -- Do not duplicate an existing geographical decision or contact worker.
     AND NOT EXISTS(SELECT 1 FROM public.network_facilities f
       WHERE f.company_id=n.id AND f.archived_at IS NULL)
     AND NOT EXISTS(SELECT 1 FROM public.network_it_geo_evidence_candidates g
       WHERE g.company_id=n.id)
     AND NOT EXISTS(SELECT 1 FROM private.net_it_region_official_locality_observations o
       WHERE o.company_id=n.id AND o.observed_at>=now()-interval '30 days')
     AND NOT EXISTS(SELECT 1 FROM private.net_it_region_geo_auto_ledger ledger
       WHERE ledger.company_id=n.id)
     AND NOT EXISTS(SELECT 1 FROM private.net_it_piemonte2_contact_research old
       WHERE old.company_id=n.id)
     AND NOT EXISTS(SELECT 1 FROM public.network_netfast3_suppressed_domains s
       WHERE s.domain=lower(btrim(n.website_domain)))
     AND (prior.company_id IS NULL
       OR (prior.status IN ('no_evidence','blocked')
         AND prior.attempt_count<3
         AND prior.claimed_at<now()-interval '72 hours')
       -- Claims interrupted by a worker/site/API failure expire after two
       -- hours but are not immediately retried; six-hour cooldown, max 3.
       OR (prior.status='claimed'
         AND prior.attempt_count<3
         AND prior.claimed_at<now()-interval '6 hours'))
   ORDER BY n.created_at,n.id
   LIMIT v_remaining
   FOR UPDATE OF n SKIP LOCKED
 LOOP
   v_token:=gen_random_uuid();
   INSERT INTO private.net_geo3b_contact_research(
      company_id,claim_token,attempt_count,status,claimed_at,completed_at,
      page_count,source_url
   ) VALUES(
      v_row.company_id,v_token,1,'claimed',v_claimed_at,NULL,0,NULL
   ) ON CONFLICT(company_id) DO UPDATE SET
      claim_token=EXCLUDED.claim_token,
      attempt_count=private.net_geo3b_contact_research.attempt_count+1,
      status='claimed',claimed_at=EXCLUDED.claimed_at,completed_at=NULL,
      page_count=0,source_url=NULL;
   -- Each accepted lease, including a retry of the same company, is charged
   -- once within the existing serialized claim transaction. No upsert here.
   INSERT INTO private.net_geo4_claim_attempts(
      claim_token,company_id,claimed_at,claim_day,charged_attempts,cutover_upper_bound
   ) VALUES(v_token,v_row.company_id,v_claimed_at,v_claim_day,1,false);
   v_items:=v_items||jsonb_build_array(jsonb_build_object(
      'company_id',v_row.company_id,'claim_token',v_token,
      'domain',v_row.website_domain,'site',v_row.website_url
   ));
 END LOOP;
 RETURN jsonb_build_object('contract','net-geo3b-contact-claim-v1',
    'status','claimed','items',v_items,'claimed',jsonb_array_length(v_items),
    'published',0);
END
$geo3b_claim$;
REVOKE ALL ON FUNCTION public.net_geo3b_contact_claim(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.net_geo3b_contact_claim(integer) TO service_role;
