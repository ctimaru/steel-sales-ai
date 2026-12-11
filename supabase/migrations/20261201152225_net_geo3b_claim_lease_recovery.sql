-- GEO3.B.1 | Restore autonomous recovery of expired, unfinished site claims.
-- An HTTP/worker error may leave the lease as "claimed". Do not lose that
-- company forever; 6h cooldown is safely beyond the existing 2h token TTL.
-- Existing 72h no_evidence/blocked cooldown, <=3 attempts and daily cap remain.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace
   WHERE n.nspname='public' AND f.proname='net_geo3b_contact_claim'
     AND pg_get_function_identity_arguments(f.oid)='p_max integer'
     AND position('prior.status IN (''no_evidence'',''blocked'')' IN pg_get_functiondef(f.oid))>0
     AND position('prior.status=''claimed''' IN pg_get_functiondef(f.oid))=0
     AND NOT has_function_privilege('authenticated','public.net_geo3b_contact_claim(integer)','execute')
 )
 THEN RAISE EXCEPTION 'GEO3B.1: source claim contract changed; stop for review';
 END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.net_geo3b_contact_claim(
 p_max integer DEFAULT 20
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $geo3b_claim$
DECLARE
 v_policy private.net_geo3b_backfill_policy%rowtype;
 v_today integer;
 v_remaining integer;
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
 -- Explicit owner policy, kill switch and serialized daily crawl ceiling.
 PERFORM pg_catalog.pg_advisory_xact_lock(810021,20267);
 SELECT * INTO v_policy FROM private.net_geo3b_backfill_policy
 WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT v_policy.enabled THEN
   RETURN jsonb_build_object('contract','net-geo3b-contact-claim-v1',
     'status','policy_disabled','items','[]'::jsonb,'published',0);
 END IF;
 SELECT count(*)::integer INTO v_today
 FROM private.net_geo3b_contact_research
 WHERE claimed_at >= (date_trunc('day',now() AT TIME ZONE 'Europe/Rome')
                        AT TIME ZONE 'Europe/Rome');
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
      v_row.company_id,v_token,1,'claimed',now(),NULL,0,NULL
   ) ON CONFLICT(company_id) DO UPDATE SET
      claim_token=EXCLUDED.claim_token,
      attempt_count=private.net_geo3b_contact_research.attempt_count+1,
      status='claimed',claimed_at=now(),completed_at=NULL,
      page_count=0,source_url=NULL;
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
COMMIT;
