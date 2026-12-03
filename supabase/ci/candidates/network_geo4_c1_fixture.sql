-- Synthetic PostgreSQL 17 fixture for the existing GEO3.B claim contract.
-- Dedicated disposable CI database only; never run against hosted projects.
DO $$ BEGIN IF current_database() <> 'geo4_ci' OR inet_server_addr() IS NULL
 THEN RAISE EXCEPTION 'Disposable geo4_ci database required'; END IF; END $$;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE SCHEMA private;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(auth.jwt()->>'sub','')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;

CREATE TABLE public.network_companies (
 id uuid PRIMARY KEY, legal_name text NOT NULL, country_code text NOT NULL,
 website_domain text NOT NULL, website_url text NOT NULL,
 publication_status text NOT NULL DEFAULT 'published',
 claimed_status text NOT NULL DEFAULT 'unclaimed',
 verification_status text NOT NULL DEFAULT 'unverified',
 archived_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.network_company_discovery_candidates (
 id uuid PRIMARY KEY, run_id uuid NOT NULL, promoted_company_id uuid NOT NULL,
 country_code text NOT NULL DEFAULT 'IT', review_status text NOT NULL DEFAULT 'published',
 canonical_domain text NOT NULL, personal_data_detected boolean DEFAULT false,
 personal_data_fields text[] DEFAULT '{}', match_company_id uuid,
 match_signals jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE private.net_it_auto2_evidence (
 id uuid PRIMARY KEY, candidate_id uuid NOT NULL, source_run_id uuid NOT NULL,
 reviewer_version text NOT NULL DEFAULT 'net-it-auto2-firstparty-v4',
 verdict text NOT NULL DEFAULT 'identity_supported',
 matched_company_name boolean NOT NULL DEFAULT true, identity_confidence numeric NOT NULL DEFAULT .96,
 observed_domain text NOT NULL, page_evidence_hash text NOT NULL DEFAULT repeat('a',64),
 source_rights_state text NOT NULL DEFAULT 'unknown', reviewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE private.net_it_auto3_publications (
 company_id uuid NOT NULL, candidate_id uuid NOT NULL, evidence_id uuid NOT NULL,
 actor_type text NOT NULL DEFAULT 'delegated_agent',
 policy text NOT NULL DEFAULT 'first_party_minimal_facts_only_v1'
);
CREATE TABLE public.network_facilities(company_id uuid, archived_at timestamptz);
CREATE TABLE public.network_it_geo_evidence_candidates(company_id uuid);
CREATE TABLE private.net_it_region_official_locality_observations(company_id uuid, observed_at timestamptz);
CREATE TABLE private.net_it_region_geo_auto_ledger(company_id uuid);
CREATE TABLE private.net_it_piemonte2_contact_research(company_id uuid);
CREATE TABLE public.network_netfast3_suppressed_domains(domain text);
CREATE TABLE private.net_geo3b_backfill_policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), enabled boolean NOT NULL DEFAULT false,
 daily_claim_cap integer NOT NULL DEFAULT 360 CHECK(daily_claim_cap BETWEEN 0 AND 480),
 owner_decision text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.net_geo3b_backfill_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_geo3b_backfill_policy FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO private.net_geo3b_backfill_policy(singleton,enabled,daily_claim_cap,owner_decision)
VALUES(true,true,360,'synthetic-only');
CREATE TABLE private.net_geo3b_contact_research (
 company_id uuid PRIMARY KEY REFERENCES public.network_companies(id),
 claim_token uuid NOT NULL DEFAULT gen_random_uuid(),
 attempt_count integer NOT NULL DEFAULT 0 CHECK(attempt_count BETWEEN 0 AND 3),
 status text NOT NULL DEFAULT 'claimed' CHECK(status IN ('claimed','sourced','no_evidence','multiple_localities','blocked')),
 claimed_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
 page_count integer NOT NULL DEFAULT 0 CHECK(page_count BETWEEN 0 AND 4), source_url text
);
ALTER TABLE private.net_geo3b_contact_research ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_geo3b_contact_research FROM PUBLIC,anon,authenticated,service_role;

-- 4 synthetic valid candidates plus 4 deliberate exclusions. Distinct fake domains.
DO $seed$
DECLARE i integer; v_id uuid; v_candidate uuid; v_evidence uuid; v_run uuid; v_domain text;
BEGIN
 FOR i IN 1..8 LOOP
  v_id:=gen_random_uuid(); v_candidate:=gen_random_uuid(); v_evidence:=gen_random_uuid(); v_run:=gen_random_uuid();
  v_domain:='geo4-fixture-'||i||'.example.test';
  INSERT INTO public.network_companies(id,legal_name,country_code,website_domain,website_url,created_at)
  VALUES(v_id,'Synthetic company '||i,'IT',v_domain,'https://'||v_domain||'/',now()-interval '10 days'+make_interval(secs=>i));
  INSERT INTO public.network_company_discovery_candidates(id,run_id,promoted_company_id,canonical_domain,personal_data_detected)
  VALUES(v_candidate,v_run,v_id,v_domain,i=6);
  INSERT INTO private.net_it_auto2_evidence(id,candidate_id,source_run_id,observed_domain,identity_confidence)
  VALUES(v_evidence,v_candidate,v_run,v_domain,CASE WHEN i=5 THEN .60 ELSE .96 END);
  INSERT INTO private.net_it_auto3_publications(company_id,candidate_id,evidence_id)
  VALUES(v_id,v_candidate,v_evidence);
  IF i=7 THEN INSERT INTO public.network_facilities(company_id) VALUES(v_id); END IF;
  IF i=8 THEN INSERT INTO public.network_netfast3_suppressed_domains(domain) VALUES(v_domain); END IF;
 END LOOP;
END
$seed$;
