-- GEO4.C1 | schema-only rehearsal derived from read-only production catalogs.
-- LOCAL REVIEW CANDIDATE. NOT a migration, NOT executable on hosted staging.
-- Restore only the eight missing private tables and four GEO3.B routines
-- needed for C1 acceptance; do not replay AUTO1/2/3 production activation,
-- alter the shared publication governance, import production rows, schedule
-- jobs, or mark historical migration versions applied.
-- A future separately reviewed staging-only maintenance operation must
-- verify the target project, exact parent columns/keys, and catalog snapshot.
-- Caller must supply a transaction, and no existing object may be overwritten.
DO $guard$
BEGIN
 IF current_database() <> 'geo4_stage_ci'
    OR current_setting('sss.geo4_stage_repair',true) IS DISTINCT FROM 'local-review'
    OR current_user <> 'postgres'
 THEN RAISE EXCEPTION 'Disposable geo4_stage_ci rehearsal only'; END IF;
 IF EXISTS (SELECT 1 FROM unnest(ARRAY['private.net_it_auto2_evidence','private.net_it_auto3_publications','private.net_it_region_geo_auto_policy','private.net_it_region_official_locality_observations','private.net_it_region_geo_auto_ledger','private.net_it_piemonte2_contact_research','private.net_geo3b_backfill_policy','private.net_geo3b_contact_research']) name
            WHERE to_regclass(name) IS NOT NULL)
    OR EXISTS (SELECT 1 FROM unnest(ARRAY['public.net_geo3b_contact_claim(integer)','public.net_geo3b_contact_record(uuid,uuid,text,integer,text,text,text,text,text)','private.net_it_region_official_text_geo_publish(text,integer,boolean)','private.net_geo3b_official_text_cycle(integer,boolean)']) signature
            WHERE to_regprocedure(signature) IS NOT NULL)
 THEN RAISE EXCEPTION 'Partial or existing GEO3 prerequisite schema: stop'; END IF;
END
$guard$;

CREATE TABLE private.net_it_auto2_evidence (
 id uuid DEFAULT gen_random_uuid() NOT NULL,
 candidate_id uuid NOT NULL,
 source_run_id uuid NOT NULL,
 reviewed_at timestamp with time zone DEFAULT now() NOT NULL,
 reviewer_kind text DEFAULT 'software_agent'::text NOT NULL,
 reviewer_version text NOT NULL,
 verdict text NOT NULL,
 reason_codes text[] DEFAULT '{}'::text[] NOT NULL,
 observed_domain text,
 matched_company_name boolean DEFAULT false NOT NULL,
 observed_business_name text,
 company_page_url text,
 page_evidence_hash text,
 source_terms_url text,
 source_rights_state text DEFAULT 'unknown'::text NOT NULL,
 identity_confidence numeric DEFAULT 0 NOT NULL,
 evidence jsonb DEFAULT '{}'::jsonb NOT NULL,
 CONSTRAINT auto2_evidence_hash CHECK (((page_evidence_hash IS NULL) OR (page_evidence_hash ~ '^[a-f0-9]{64}$'::text))),
 CONSTRAINT net_it_auto2_evidence_candidate_id_fkey FOREIGN KEY (candidate_id) REFERENCES public.network_company_discovery_candidates(id),
 CONSTRAINT net_it_auto2_evidence_evidence_check CHECK ((pg_column_size(evidence) <= 8192)),
 CONSTRAINT net_it_auto2_evidence_identity_confidence_check CHECK (((identity_confidence >= (0)::numeric) AND (identity_confidence <= (1)::numeric))),
 CONSTRAINT net_it_auto2_evidence_pkey PRIMARY KEY (id),
 CONSTRAINT net_it_auto2_evidence_reviewer_kind_check CHECK ((reviewer_kind = 'software_agent'::text)),
 CONSTRAINT net_it_auto2_evidence_reviewer_version_check CHECK (((length(reviewer_version) >= 5) AND (length(reviewer_version) <= 80))),
 CONSTRAINT net_it_auto2_evidence_source_rights_state_check CHECK ((source_rights_state = ANY (ARRAY['unknown'::text, 'restricts_reuse'::text]))),
 CONSTRAINT net_it_auto2_evidence_source_run_id_fkey FOREIGN KEY (source_run_id) REFERENCES public.network_company_discovery_runs(id),
 CONSTRAINT net_it_auto2_evidence_verdict_check CHECK ((verdict = ANY (ARRAY['identity_supported'::text, 'needs_human'::text, 'blocked'::text])))
);
ALTER TABLE private.net_it_auto2_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.net_it_auto2_evidence FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX net_it_auto2_evidence_candidate_time ON private.net_it_auto2_evidence USING btree (candidate_id, reviewed_at DESC);

CREATE TABLE private.net_it_auto3_publications (
 candidate_id uuid NOT NULL,
 company_id uuid NOT NULL,
 evidence_id uuid NOT NULL,
 authorized_by uuid NOT NULL,
 actor_type text DEFAULT 'delegated_agent'::text NOT NULL,
 policy text DEFAULT 'first_party_minimal_facts_only_v1'::text NOT NULL,
 published_at timestamp with time zone DEFAULT now() NOT NULL,
 CONSTRAINT net_it_auto3_publications_actor_type_check CHECK ((actor_type = 'delegated_agent'::text)),
 CONSTRAINT net_it_auto3_publications_authorized_by_fkey FOREIGN KEY (authorized_by) REFERENCES auth.users(id),
 CONSTRAINT net_it_auto3_publications_candidate_id_fkey FOREIGN KEY (candidate_id) REFERENCES public.network_company_discovery_candidates(id),
 CONSTRAINT net_it_auto3_publications_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.network_companies(id),
 CONSTRAINT net_it_auto3_publications_company_id_key UNIQUE (company_id),
 CONSTRAINT net_it_auto3_publications_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES private.net_it_auto2_evidence(id),
 CONSTRAINT net_it_auto3_publications_pkey PRIMARY KEY (candidate_id)
);
ALTER TABLE private.net_it_auto3_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.net_it_auto3_publications FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX net_it_auto3_publications_time ON private.net_it_auto3_publications USING btree (published_at DESC);

CREATE TABLE private.net_it_region_geo_auto_policy (
 region text NOT NULL,
 enabled boolean DEFAULT false NOT NULL,
 owner_decision text NOT NULL,
 created_at timestamp with time zone DEFAULT now() NOT NULL,
 updated_at timestamp with time zone DEFAULT now() NOT NULL,
 CONSTRAINT net_it_region_geo_auto_policy_pkey PRIMARY KEY (region)
);
ALTER TABLE private.net_it_region_geo_auto_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.net_it_region_geo_auto_policy FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE private.net_it_region_official_locality_observations (
 id uuid DEFAULT gen_random_uuid() NOT NULL,
 company_id uuid NOT NULL,
 domain text NOT NULL,
 source_url text NOT NULL,
 source_excerpt text NOT NULL,
 country_code text DEFAULT 'IT'::text NOT NULL,
 region text NOT NULL,
 province_code text NOT NULL,
 city text NOT NULL,
 postal_code text NOT NULL,
 evidence_type text DEFAULT 'first_party_public_contact'::text NOT NULL,
 observed_at timestamp with time zone DEFAULT now() NOT NULL,
 created_at timestamp with time zone DEFAULT now() NOT NULL,
 CONSTRAINT net_it_region_official_locali_company_id_source_url_postal__key UNIQUE (company_id, source_url, postal_code, city),
 CONSTRAINT net_it_region_official_locality_observatio_source_excerpt_check CHECK (((char_length(source_excerpt) >= 18) AND (char_length(source_excerpt) <= 500))),
 CONSTRAINT net_it_region_official_locality_observation_evidence_type_check CHECK ((evidence_type = 'first_party_public_contact'::text)),
 CONSTRAINT net_it_region_official_locality_observation_province_code_check CHECK ((province_code ~ '^[A-Z]{2}$'::text)),
 CONSTRAINT net_it_region_official_locality_observations_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.network_companies(id),
 CONSTRAINT net_it_region_official_locality_observations_country_code_check CHECK ((country_code = 'IT'::text)),
 CONSTRAINT net_it_region_official_locality_observations_pkey PRIMARY KEY (id),
 CONSTRAINT net_it_region_official_locality_observations_postal_code_check CHECK ((postal_code ~ '^[0-9]{5}$'::text)),
 CONSTRAINT net_it_region_official_locality_observations_source_url_check CHECK (((source_url ~* '^https://[^[:space:]]+$'::text) AND (length(source_url) <= 2000)))
);
ALTER TABLE private.net_it_region_official_locality_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.net_it_region_official_locality_observations FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX net_it_region_official_locality_region ON private.net_it_region_official_locality_observations USING btree (region, created_at);

CREATE TABLE private.net_it_region_geo_auto_ledger (
 candidate_id uuid NOT NULL,
 company_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 source_run_id uuid NOT NULL,
 source_url text NOT NULL,
 source_domain text NOT NULL,
 istat_code text NOT NULL,
 province_code text NOT NULL,
 region text NOT NULL,
 city text NOT NULL,
 actor_type text DEFAULT 'maintenance_agent'::text NOT NULL,
 published_at timestamp with time zone DEFAULT now() NOT NULL,
 CONSTRAINT net_it_region_geo_auto_ledger_actor_type_check CHECK ((actor_type = 'maintenance_agent'::text)),
 CONSTRAINT net_it_region_geo_auto_ledger_candidate_id_fkey FOREIGN KEY (candidate_id) REFERENCES public.network_company_discovery_candidates(id),
 CONSTRAINT net_it_region_geo_auto_ledger_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.network_companies(id),
 CONSTRAINT net_it_region_geo_auto_ledger_company_id_key UNIQUE (company_id),
 CONSTRAINT net_it_region_geo_auto_ledger_facility_id_fkey FOREIGN KEY (facility_id) REFERENCES public.network_facilities(id),
 CONSTRAINT net_it_region_geo_auto_ledger_facility_id_key UNIQUE (facility_id),
 CONSTRAINT net_it_region_geo_auto_ledger_istat_code_fkey FOREIGN KEY (istat_code) REFERENCES public.network_it_municipalities(istat_code),
 CONSTRAINT net_it_region_geo_auto_ledger_pkey PRIMARY KEY (candidate_id),
 CONSTRAINT net_it_region_geo_auto_ledger_source_run_id_fkey FOREIGN KEY (source_run_id) REFERENCES public.network_company_discovery_runs(id)
);
ALTER TABLE private.net_it_region_geo_auto_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.net_it_region_geo_auto_ledger FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX net_it_region_geo_auto_ledger_region ON private.net_it_region_geo_auto_ledger USING btree (region, published_at);

CREATE TABLE private.net_it_piemonte2_contact_research (
 company_id uuid NOT NULL,
 claim_token uuid DEFAULT gen_random_uuid() NOT NULL,
 attempt_count integer DEFAULT 0 NOT NULL,
 status text DEFAULT 'claimed'::text NOT NULL,
 claimed_at timestamp with time zone DEFAULT now() NOT NULL,
 completed_at timestamp with time zone,
 page_count integer DEFAULT 0 NOT NULL,
 source_url text,
 status_note text DEFAULT ''::text NOT NULL,
 CONSTRAINT net_it_piemonte2_contact_research_attempt_count_check CHECK (((attempt_count >= 0) AND (attempt_count <= 3))),
 CONSTRAINT net_it_piemonte2_contact_research_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.network_companies(id),
 CONSTRAINT net_it_piemonte2_contact_research_page_count_check CHECK (((page_count >= 0) AND (page_count <= 4))),
 CONSTRAINT net_it_piemonte2_contact_research_pkey PRIMARY KEY (company_id),
 CONSTRAINT net_it_piemonte2_contact_research_status_check CHECK ((status = ANY (ARRAY['claimed'::text, 'sourced'::text, 'no_evidence'::text, 'multiple_localities'::text, 'blocked'::text])))
);
ALTER TABLE private.net_it_piemonte2_contact_research ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.net_it_piemonte2_contact_research FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE private.net_geo3b_backfill_policy (
 singleton boolean DEFAULT true NOT NULL,
 enabled boolean DEFAULT false NOT NULL,
 daily_claim_cap integer DEFAULT 360 NOT NULL,
 owner_decision text NOT NULL,
 updated_at timestamp with time zone DEFAULT now() NOT NULL,
 CONSTRAINT net_geo3b_backfill_policy_daily_claim_cap_check CHECK (((daily_claim_cap >= 0) AND (daily_claim_cap <= 480))),
 CONSTRAINT net_geo3b_backfill_policy_pkey PRIMARY KEY (singleton),
 CONSTRAINT net_geo3b_backfill_policy_singleton_check CHECK (singleton)
);
ALTER TABLE private.net_geo3b_backfill_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.net_geo3b_backfill_policy FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE private.net_geo3b_contact_research (
 company_id uuid NOT NULL,
 claim_token uuid DEFAULT gen_random_uuid() NOT NULL,
 attempt_count integer DEFAULT 0 NOT NULL,
 status text DEFAULT 'claimed'::text NOT NULL,
 claimed_at timestamp with time zone DEFAULT now() NOT NULL,
 completed_at timestamp with time zone,
 page_count integer DEFAULT 0 NOT NULL,
 source_url text,
 CONSTRAINT net_geo3b_contact_research_attempt_count_check CHECK (((attempt_count >= 0) AND (attempt_count <= 3))),
 CONSTRAINT net_geo3b_contact_research_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.network_companies(id),
 CONSTRAINT net_geo3b_contact_research_page_count_check CHECK (((page_count >= 0) AND (page_count <= 4))),
 CONSTRAINT net_geo3b_contact_research_pkey PRIMARY KEY (company_id),
 CONSTRAINT net_geo3b_contact_research_status_check CHECK ((status = ANY (ARRAY['claimed'::text, 'sourced'::text, 'no_evidence'::text, 'multiple_localities'::text, 'blocked'::text])))
);
ALTER TABLE private.net_geo3b_contact_research ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.net_geo3b_contact_research FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX net_geo3b_research_claimed_at ON private.net_geo3b_contact_research USING btree (claimed_at);

CREATE OR REPLACE FUNCTION public.net_geo3b_contact_claim(p_max integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;
REVOKE ALL ON FUNCTION public.net_geo3b_contact_claim(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.net_geo3b_contact_claim(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.net_geo3b_contact_record(p_company_id uuid, p_claim_token uuid, p_status text, p_pages integer DEFAULT 0, p_source_url text DEFAULT NULL::text, p_excerpt text DEFAULT NULL::text, p_postal_code text DEFAULT NULL::text, p_city text DEFAULT NULL::text, p_province_code text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;
REVOKE ALL ON FUNCTION public.net_geo3b_contact_record(uuid,uuid,text,integer,text,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.net_geo3b_contact_record(uuid,uuid,text,integer,text,text,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION private.net_it_region_official_text_geo_publish(p_region text DEFAULT 'Piemonte'::text, p_max integer DEFAULT 25, p_dry_run boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_row record;
  v_id uuid;
  v_ready integer:=0;
  v_written integer:=0;
  v_items jsonb:='[]'::jsonb;
BEGIN
  IF session_user<>'postgres' OR auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'Maintenance-only first-party locality publisher' USING ERRCODE='42501';
  END IF;
  IF p_max IS NULL OR p_max NOT BETWEEN 1 AND 25 OR p_dry_run IS NULL THEN
    RAISE EXCEPTION 'Batch must be bounded and dry_run explicit' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM private.net_it_region_geo_auto_policy
                 WHERE region=p_region AND enabled) THEN
    RETURN jsonb_build_object('contract','net-it-region-official-text-v1',
      'status','region_not_authorized','ready',0,'published',0);
  END IF;
  IF NOT p_dry_run THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(810021,20263);
    LOCK TABLE public.network_facilities IN SHARE ROW EXCLUSIVE MODE;
  END IF;
  FOR v_row IN
    SELECT o.id observation_id, c.id candidate_id, c.run_id source_run_id,
           n.id company_id, n.website_domain source_domain,
           o.source_url,o.city,o.region,o.postal_code,o.province_code,m.istat_code
    FROM private.net_it_region_official_locality_observations o
    JOIN public.network_companies n ON n.id=o.company_id
    JOIN public.network_company_discovery_candidates c
      ON c.promoted_company_id=n.id AND c.canonical_domain=lower(btrim(o.domain))
    JOIN private.net_it_auto3_publications a
      ON a.candidate_id=c.id AND a.company_id=n.id
    JOIN private.net_it_auto2_evidence e
      ON e.id=a.evidence_id AND e.candidate_id=c.id AND e.source_run_id=c.run_id
    JOIN public.network_it_municipalities m
      ON m.is_current AND m.region_name=p_region
      AND lower(btrim(m.municipality_name))=lower(btrim(o.city))
      AND m.province_code=o.province_code
    WHERE o.region=p_region AND o.country_code='IT'
      AND o.observed_at>=now()-interval '30 days'
      AND lower(btrim(o.domain))=lower(btrim(n.website_domain))
      AND o.source_url~*'^https://'
      AND lower(regexp_replace(split_part(split_part(o.source_url,'/',3),':',1),'^www[.]',''))
          =lower(btrim(o.domain))
      AND position(o.postal_code IN o.source_excerpt)>0
      -- First-party address must show the municipality verbatim; a small
      -- documented Piedmont abbreviation 'C.se' is accepted for 'Canavese'
      -- only when the current ISTAT municipality and TO are both exact.
      AND (
        position(lower(btrim(o.city)) IN lower(o.source_excerpt))>0
        OR (
          o.province_code='TO'
          AND lower(btrim(o.city)) LIKE '% canavese'
          AND position(
            replace(lower(btrim(o.city)),' canavese',' c.se')
            IN lower(o.source_excerpt)
          )>0
        )
      )
      -- Province: '(TO)', isolated 'TO', or the official extended name
      -- following a DIFFERENT municipality (Paruzzaro, Novara). Never infer
      -- province from a city with the same name (Torino, Torino).
      AND (
        position('('||o.province_code||')' IN o.source_excerpt)>0
        OR lower(o.source_excerpt) ~ (
          '(^|[^[:alpha:]])'||lower(o.province_code)||'([^[:alpha:]]|$)'
        )
        OR (
          lower(m.province_name) <> lower(o.city)
          AND position(
            lower(m.province_name) IN
            substring(lower(o.source_excerpt)
                      FROM greatest(1,position(lower(o.city) IN lower(o.source_excerpt)))
                      FOR 100)
          )>0
        )
      )
      -- All variants must remain an actual company-address statement,
      -- not a service-area/SEO location. The source URL still must be
      -- HTTPS on the same already-published, identity-proven domain.
      AND lower(o.source_excerpt) ~
          '(via |viale |strada |corso |piazza |sede |stabilimento|unit[aà] locale|loc[.]|s[.]p[.]|address|contatti)'
      AND n.country_code='IT' AND n.publication_status='published'
      AND n.claimed_status='unclaimed' AND n.verification_status='unverified'
      AND n.archived_at IS NULL
      AND c.country_code='IT' AND c.review_status='published'
      AND c.personal_data_detected IS NOT TRUE
      AND cardinality(coalesce(c.personal_data_fields,'{}'::text[]))=0
      AND c.match_company_id IS NULL
      AND a.actor_type='delegated_agent'
      AND a.policy='first_party_minimal_facts_only_v1'
      AND e.verdict='identity_supported' AND e.matched_company_name IS TRUE
      AND e.reviewer_version='net-it-auto2-firstparty-v4'
      AND e.identity_confidence>=0.94
      AND e.observed_domain=lower(btrim(o.domain))
      AND e.page_evidence_hash~'^[a-f0-9]{64}$'
      AND e.source_rights_state='unknown'
      AND NOT EXISTS(SELECT 1 FROM public.network_facilities f
         WHERE f.company_id=n.id AND f.archived_at IS NULL)
      AND NOT EXISTS(SELECT 1 FROM public.network_it_geo_evidence_candidates ge
         WHERE ge.company_id=n.id)
      -- Do not arbitrarily pick among different sourced municipalities.
      AND NOT EXISTS (
        SELECT 1 FROM private.net_it_region_official_locality_observations o2
        WHERE o2.company_id=o.company_id
          AND o2.observed_at>=now()-interval '30 days'
          AND (o2.city,o2.province_code) IS DISTINCT FROM (o.city,o.province_code)
      )
      AND NOT EXISTS(SELECT 1 FROM private.net_it_region_geo_auto_ledger l
         WHERE l.company_id=n.id OR l.candidate_id=c.id)
      AND NOT EXISTS(SELECT 1 FROM public.network_netfast3_suppressed_domains s
         WHERE s.domain=lower(btrim(o.domain)))
    ORDER BY o.created_at,o.id
    LIMIT p_max
    FOR UPDATE OF c SKIP LOCKED
  LOOP
    IF EXISTS(SELECT 1 FROM public.network_facilities
              WHERE company_id=v_row.company_id AND archived_at IS NULL) THEN
      CONTINUE;
    END IF;
    v_ready:=v_ready+1;
    v_items:=v_items||jsonb_build_array(jsonb_build_object(
      'company_id',v_row.company_id,'city',v_row.city,
      'province',v_row.province_code,'source_url',v_row.source_url));
    IF p_dry_run THEN CONTINUE; END IF;
    INSERT INTO public.network_facilities(
      company_id,name,facility_type,city,region,country_code,
      publication_status,verification_status
    ) VALUES (
      v_row.company_id,'Sede — '||v_row.city,'site',v_row.city,v_row.region,
      'IT','published','unverified'
    ) RETURNING id INTO v_id;
    INSERT INTO private.net_it_region_geo_auto_ledger(
      candidate_id,company_id,facility_id,source_run_id,source_url,
      source_domain,istat_code,province_code,region,city
    ) VALUES(
      v_row.candidate_id,v_row.company_id,v_id,v_row.source_run_id,
      v_row.source_url,v_row.source_domain,v_row.istat_code,
      v_row.province_code,v_row.region,v_row.city
    );
    v_written:=v_written+1;
  END LOOP;
  RETURN jsonb_build_object(
    'contract','net-it-region-official-text-v1',
    'status',CASE WHEN p_dry_run THEN 'preview_only' ELSE 'published' END,
    'ready',v_ready,'published',v_written,
    'verification_status','unverified','items',v_items);
END
$function$;
REVOKE ALL ON FUNCTION private.net_it_region_official_text_geo_publish(text,integer,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.net_geo3b_official_text_cycle(p_max_per_region integer DEFAULT 25, p_dry_run boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 v_regions text[];
 v_priority_region text;
 v_selected text[] := ARRAY[]::text[];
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
 -- The first hourly slot publishes the oldest backlog from an eligible
 -- region. This is a priority ONLY for sourced first-party GEO3.B evidence;
 -- the delegated maintenance publisher still verifies every individual
 -- company's identity, rights, ISTAT city and source freshness.
 SELECT o.region INTO v_priority_region
 FROM private.net_it_region_official_locality_observations o
 JOIN private.net_geo3b_contact_research b
   ON b.company_id=o.company_id AND b.status='sourced'
 JOIN public.network_companies n ON n.id=o.company_id
 WHERE o.region=ANY(v_regions)
   AND o.observed_at>=now()-interval '30 days'
   AND n.publication_status='published' AND n.country_code='IT'
   AND n.archived_at IS NULL
   AND n.claimed_status='unclaimed' AND n.verification_status='unverified'
   AND NOT EXISTS (
     SELECT 1 FROM public.network_facilities f
     WHERE f.company_id=o.company_id AND f.archived_at IS NULL
   )
   AND NOT EXISTS (
     SELECT 1 FROM private.net_it_region_geo_auto_ledger ledger
     WHERE ledger.company_id=o.company_id
   )
 GROUP BY o.region
 ORDER BY count(DISTINCT o.company_id) DESC,min(o.observed_at),o.region
 LIMIT 1;

 -- Keep a second slot for round-robin fairness across every enabled
 -- non-Piemonte/non-Lombardia region, even under a constant priority backlog.
 -- Never exceed the original two regions x 25 records/hour limit.
 IF v_priority_region IS NOT NULL THEN
   v_selected:=array_append(v_selected,v_priority_region);
 END IF;
 v_hour:=floor(extract(epoch FROM now())/3600)::bigint;
 FOR i IN 0..cardinality(v_regions)-1 LOOP
   EXIT WHEN cardinality(v_selected)>=least(2,cardinality(v_regions));
   v_idx:=(mod(v_hour*2+i,cardinality(v_regions))+1)::integer;
   v_region:=v_regions[v_idx];
   IF NOT (v_region=ANY(v_selected)) THEN
     v_selected:=array_append(v_selected,v_region);
   END IF;
 END LOOP;

 FOREACH v_region IN ARRAY v_selected LOOP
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
   'verification_status','unverified','regions',v_rows,
   'priority_region',v_priority_region);
END
$function$;
REVOKE ALL ON FUNCTION private.net_geo3b_official_text_cycle(integer,boolean) FROM PUBLIC,anon,authenticated,service_role;

-- Only a deliberately disabled staging policy; no historical authorization.
INSERT INTO private.net_geo3b_backfill_policy(singleton,enabled,daily_claim_cap,owner_decision)
VALUES(true,false,360,'synthetic-rehearsal-disabled');
-- No enabled regional policies and no cron registration.
