-- NETWORK-GEO3.B: recover company-owned postal localities absent from the first crawl.
-- No discovery/promotion, company claim or automatic trust upgrade.
-- Service-only bounded source research writes PRIVATE observations; only
-- pre-existing maintenance-only ISTAT publisher creates UNVERIFIED facilities.
-- Depends on GEO3.A policy rotation (same coordinated release).
BEGIN;

CREATE TABLE IF NOT EXISTS private.net_geo3b_backfill_policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 enabled boolean NOT NULL DEFAULT false,
 daily_claim_cap integer NOT NULL DEFAULT 360 CHECK (daily_claim_cap BETWEEN 0 AND 480),
 owner_decision text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.net_geo3b_backfill_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_geo3b_backfill_policy FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO private.net_geo3b_backfill_policy(singleton,enabled,daily_claim_cap,owner_decision)
VALUES(true,true,360,
 'NETWORK-GEO3.B founder-directed official-site geographic backfill, 2026-12-01; first-party business address evidence only; staged before independent gated publication.')
ON CONFLICT(singleton) DO NOTHING;

CREATE TABLE IF NOT EXISTS private.net_geo3b_contact_research (
 company_id uuid PRIMARY KEY REFERENCES public.network_companies(id),
 claim_token uuid NOT NULL DEFAULT gen_random_uuid(),
 attempt_count integer NOT NULL DEFAULT 0 CHECK(attempt_count BETWEEN 0 AND 3),
 status text NOT NULL DEFAULT 'claimed'
   CHECK(status IN ('claimed','sourced','no_evidence','multiple_localities','blocked')),
 claimed_at timestamptz NOT NULL DEFAULT now(),
 completed_at timestamptz,
 page_count integer NOT NULL DEFAULT 0 CHECK(page_count BETWEEN 0 AND 4),
 source_url text
);
CREATE INDEX IF NOT EXISTS net_geo3b_research_claimed_at
 ON private.net_geo3b_contact_research(claimed_at);
ALTER TABLE private.net_geo3b_contact_research ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_geo3b_contact_research FROM PUBLIC,anon,authenticated,service_role;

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
         AND prior.claimed_at<now()-interval '72 hours'))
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
REVOKE ALL ON FUNCTION public.net_geo3b_contact_claim(integer)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.net_geo3b_contact_claim(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.net_geo3b_contact_record(
 p_company_id uuid, p_claim_token uuid, p_status text,
 p_pages integer DEFAULT 0, p_source_url text DEFAULT NULL,
 p_excerpt text DEFAULT NULL, p_postal_code text DEFAULT NULL,
 p_city text DEFAULT NULL, p_province_code text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $geo3b_record$
DECLARE
 v_company public.network_companies%rowtype;
 v_claim private.net_geo3b_contact_research%rowtype;
 v_city text;
 v_region text;
 v_istat_matches integer;
 v_inserted integer := 0;
BEGIN
 IF coalesce(auth.jwt()->>'role','') <> 'service_role'
   OR auth.uid() IS NOT NULL THEN
   RAISE EXCEPTION 'Backend service role required, without a user JWT'
     USING ERRCODE='42501';
 END IF;
 IF p_status NOT IN ('sourced','no_evidence','multiple_localities','blocked')
   OR p_pages IS NULL OR p_pages NOT BETWEEN 0 AND 4 THEN
   RAISE EXCEPTION 'Invalid GEO3B outcome or page bound' USING ERRCODE='22023';
 END IF;
 SELECT * INTO v_claim FROM private.net_geo3b_contact_research
 WHERE company_id=p_company_id AND claim_token=p_claim_token
   AND status='claimed' AND claimed_at>=now()-interval '2 hours'
 FOR UPDATE;
 IF NOT FOUND THEN
   RAISE EXCEPTION 'No fresh matching geographic claim' USING ERRCODE='42501';
 END IF;
 SELECT * INTO v_company FROM public.network_companies
 WHERE id=p_company_id AND publication_status='published'
   AND country_code='IT' AND claimed_status='unclaimed'
   AND verification_status='unverified' AND archived_at IS NULL;
 IF NOT FOUND THEN
   RAISE EXCEPTION 'Company no longer eligible for geographic research'
     USING ERRCODE='42501';
 END IF;
 IF p_status='sourced' THEN
   IF p_pages=0 OR p_source_url IS NULL OR p_source_url !~* '^https://[^[:space:]]+$'
      OR length(p_source_url)>2000
      OR lower(regexp_replace(
          split_part(split_part(p_source_url,'/',3),':',1),'^www[.]',''
        ))<>lower(btrim(v_company.website_domain))
      OR p_postal_code !~ '^[0-9]{5}$'
      OR p_province_code !~ '^[A-Z]{2}$'
      OR char_length(btrim(coalesce(p_city,''))) NOT BETWEEN 2 AND 120
      OR char_length(coalesce(p_excerpt,'')) NOT BETWEEN 18 AND 500
      OR position(p_postal_code IN p_excerpt)=0
      OR position(lower(btrim(p_city)) IN lower(p_excerpt))=0
      OR lower(p_excerpt) !~ ('(^|[^[:alpha:]])'
          || lower(p_province_code) || '([^[:alpha:]]|$)')
      OR lower(p_excerpt) !~
         '(via |viale |strada |corso |piazza |sede |stabilimento|unit[aà] locale|loc[.]|indirizzo|contatti|address)'
      OR p_excerpt ~* '[a-z0-9._%+-]+@[a-z0-9.-]+[.][a-z]{2,}'
   THEN
     RAISE EXCEPTION 'Incomplete or untrusted first-party business locality'
       USING ERRCODE='22023';
   END IF;
   SELECT min(m.municipality_name),min(m.region_name),
          count(DISTINCT m.istat_code)::integer
   INTO v_city,v_region,v_istat_matches
   FROM public.network_it_municipalities m
   WHERE m.is_current AND m.province_code=p_province_code
     AND lower(btrim(m.municipality_name))=lower(btrim(p_city));
   IF v_istat_matches<>1 OR NOT EXISTS(
      SELECT 1 FROM private.net_it_region_geo_auto_policy policy
      WHERE policy.region=v_region AND policy.enabled
   ) THEN
     RAISE EXCEPTION 'Exact ISTAT city+province or region policy missing'
       USING ERRCODE='22023';
   END IF;
   -- Recheck the delegated publication evidence at the moment of staging.
   IF NOT EXISTS(
     SELECT 1 FROM public.network_company_discovery_candidates c
     JOIN private.net_it_auto3_publications a
       ON a.candidate_id=c.id AND a.company_id=p_company_id
     JOIN private.net_it_auto2_evidence proof
       ON proof.id=a.evidence_id AND proof.candidate_id=c.id
         AND proof.source_run_id=c.run_id
     WHERE c.promoted_company_id=p_company_id AND c.country_code='IT'
       AND c.review_status='published'
       AND c.canonical_domain=lower(btrim(v_company.website_domain))
       AND c.personal_data_detected IS NOT TRUE
       AND cardinality(coalesce(c.personal_data_fields,'{}'::text[]))=0
       AND c.match_company_id IS NULL AND c.match_signals='[]'::jsonb
       AND a.actor_type='delegated_agent'
       AND a.policy='first_party_minimal_facts_only_v1'
       AND proof.reviewer_version='net-it-auto2-firstparty-v4'
       AND proof.verdict='identity_supported'
       AND proof.matched_company_name IS TRUE
       AND proof.identity_confidence>=0.94
       AND proof.observed_domain=lower(btrim(v_company.website_domain))
       AND proof.page_evidence_hash ~ '^[a-f0-9]{64}$'
       AND proof.source_rights_state='unknown'
       AND proof.reviewed_at>=now()-interval '30 days'
   ) THEN
     RAISE EXCEPTION 'Delegated source identity no longer eligible'
       USING ERRCODE='42501';
   END IF;
   IF EXISTS(SELECT 1 FROM public.network_facilities f
       WHERE f.company_id=p_company_id AND f.archived_at IS NULL)
      OR EXISTS(SELECT 1 FROM public.network_it_geo_evidence_candidates g
       WHERE g.company_id=p_company_id)
      OR EXISTS(SELECT 1 FROM private.net_it_region_geo_auto_ledger l
       WHERE l.company_id=p_company_id)
      OR EXISTS(SELECT 1 FROM private.net_it_region_official_locality_observations o
       WHERE o.company_id=p_company_id
         AND o.observed_at>=now()-interval '30 days'
         AND (lower(btrim(o.city)),o.province_code)
             IS DISTINCT FROM (lower(btrim(v_city)),p_province_code))
   THEN
     RAISE EXCEPTION 'Existing or conflicting geographic decision'
       USING ERRCODE='42501';
   END IF;
   INSERT INTO private.net_it_region_official_locality_observations(
      company_id,domain,source_url,source_excerpt,country_code,
      region,province_code,city,postal_code
   ) VALUES(
      p_company_id,lower(btrim(v_company.website_domain)),p_source_url,
      p_excerpt,'IT',v_region,p_province_code,v_city,p_postal_code
   ) ON CONFLICT(company_id,source_url,postal_code,city) DO NOTHING;
   GET DIAGNOSTICS v_inserted = ROW_COUNT;
 ELSIF p_source_url IS NOT NULL OR p_excerpt IS NOT NULL
       OR p_postal_code IS NOT NULL OR p_city IS NOT NULL
       OR p_province_code IS NOT NULL THEN
   RAISE EXCEPTION 'Non-sourced outcomes cannot stage geography'
     USING ERRCODE='22023';
 END IF;
 UPDATE private.net_geo3b_contact_research
 SET status=p_status,completed_at=now(),page_count=p_pages,
     source_url=CASE WHEN p_status='sourced' THEN p_source_url ELSE NULL END
 WHERE company_id=p_company_id AND claim_token=p_claim_token;
 RETURN jsonb_build_object('contract','net-geo3b-contact-record-v1',
    'status',p_status,'observations_recorded',v_inserted,'published',0);
END
$geo3b_record$;
REVOKE ALL ON FUNCTION public.net_geo3b_contact_record(
 uuid,uuid,text,integer,text,text,text,text,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.net_geo3b_contact_record(
 uuid,uuid,text,integer,text,text,text,text,text)
 TO service_role;

-- Source observations are processed through the EXISTING maintenance-only
-- ISTAT and source-identity guarded publisher; no public write RPC is added.
-- GEO3.A runs :53. This small cycle runs :55, after crawler's :37 research.
CREATE OR REPLACE FUNCTION private.net_geo3b_official_text_cycle(
 p_max_per_region integer DEFAULT 25,
 p_dry_run boolean DEFAULT true
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $geo3b_cycle$
DECLARE
 v_regions text[];
 v_hour bigint;
 v_idx integer;
 v_region text;
 v_result jsonb;
 v_rows jsonb := '[]'::jsonb;
 v_ready integer := 0;
 v_published integer := 0;
 i integer;
BEGIN
 IF session_user <> 'postgres' OR auth.uid() IS NOT NULL THEN
   RAISE EXCEPTION 'Maintenance-only first-party locality publication'
     USING ERRCODE='42501';
 END IF;
 IF p_max_per_region IS NULL OR p_max_per_region NOT BETWEEN 1 AND 25
    OR p_dry_run IS NULL THEN
   RAISE EXCEPTION 'Bounded geographic publication required'
     USING ERRCODE='22023';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM private.net_geo3b_backfill_policy
               WHERE singleton AND enabled) THEN
   RETURN jsonb_build_object('contract','net-geo3b-official-cycle-v1',
     'status','policy_disabled','ready',0,'published',0,'regions','[]'::jsonb);
 END IF;
 SELECT array_agg(p.region ORDER BY p.region) INTO v_regions
 FROM private.net_it_region_geo_auto_policy p
 WHERE p.enabled AND p.region NOT IN ('Piemonte','Lombardia')
   AND EXISTS(SELECT 1 FROM public.network_it_municipalities m
              WHERE m.is_current AND m.region_name=p.region);
 IF cardinality(v_regions) IS NULL OR cardinality(v_regions)=0 THEN
   RETURN jsonb_build_object('contract','net-geo3b-official-cycle-v1',
     'status','no_authorized_regions','ready',0,'published',0,'regions','[]'::jsonb);
 END IF;
 v_hour:=floor(extract(epoch FROM now())/3600)::bigint;
 FOR i IN 0..least(1,cardinality(v_regions)-1) LOOP
   v_idx:=(mod(v_hour*2+i,cardinality(v_regions))+1)::integer;
   v_region:=v_regions[v_idx];
   v_result:=private.net_it_region_official_text_geo_publish(
     v_region,p_max_per_region,p_dry_run
   );
   IF v_result->>'contract' IS DISTINCT FROM 'net-it-region-official-text-v1' THEN
     RAISE EXCEPTION 'Unexpected official locality publisher contract';
   END IF;
   v_rows:=v_rows||jsonb_build_array(jsonb_build_object(
     'region',v_region,'ready',coalesce((v_result->>'ready')::integer,0),
     'published',coalesce((v_result->>'published')::integer,0),
     'status',v_result->>'status'
   ));
   v_ready:=v_ready+coalesce((v_result->>'ready')::integer,0);
   v_published:=v_published+coalesce((v_result->>'published')::integer,0);
 END LOOP;
 RETURN jsonb_build_object('contract','net-geo3b-official-cycle-v1',
   'status',CASE WHEN p_dry_run THEN 'preview_only' ELSE 'completed' END,
   'ready',v_ready,'published',v_published,
   'verification_status','unverified','regions',v_rows);
END
$geo3b_cycle$;
REVOKE ALL ON FUNCTION private.net_geo3b_official_text_cycle(integer,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
SELECT cron.schedule('net-geo3b-official-text-cycle','55 * * * *',
 $cron$SELECT private.net_geo3b_official_text_cycle(25,false);$cron$);
COMMIT;
