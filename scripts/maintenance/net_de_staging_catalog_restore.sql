-- MAINT-ACCESS1: staging-only schema repair candidate, not an historical migration.
-- Source: read-only production catalog snapshot, 2026-12-02. NO row data.
-- Caller supplies transaction, staging identity and reviewed manifest checks.
SET LOCAL search_path = public, pg_catalog;

CREATE TABLE private."net_it_seed1_index_sources" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "source_url" text NOT NULL,
  "source_kind" text NOT NULL,
  "label" text,
  "enabled" boolean DEFAULT true NOT NULL,
  "max_links" integer DEFAULT 300 NOT NULL,
  "min_interval_hours" integer DEFAULT 168 NOT NULL,
  "last_harvested_at" timestamp with time zone,
  "last_result" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "added_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "profile_path_pattern" text
);
ALTER TABLE private."net_it_seed1_index_sources" ADD CONSTRAINT "net_it_seed1_index_sources_added_by_fkey" FOREIGN KEY (added_by) REFERENCES auth.users(id);
ALTER TABLE private."net_it_seed1_index_sources" ADD CONSTRAINT "net_it_seed1_index_sources_label_check" CHECK (label IS NULL OR char_length(label) <= 255);
ALTER TABLE private."net_it_seed1_index_sources" ADD CONSTRAINT "net_it_seed1_index_sources_last_result_check" CHECK (pg_column_size(last_result) <= 4096);
ALTER TABLE private."net_it_seed1_index_sources" ADD CONSTRAINT "net_it_seed1_index_sources_max_links_check" CHECK (max_links >= 1 AND max_links <= 1000);
ALTER TABLE private."net_it_seed1_index_sources" ADD CONSTRAINT "net_it_seed1_index_sources_min_interval_hours_check" CHECK (min_interval_hours >= 24 AND min_interval_hours <= 8760);
ALTER TABLE private."net_it_seed1_index_sources" ADD CONSTRAINT "net_it_seed1_index_sources_pkey" PRIMARY KEY (id);
ALTER TABLE private."net_it_seed1_index_sources" ADD CONSTRAINT "net_it_seed1_index_sources_profile_path_pattern_check" CHECK (profile_path_pattern IS NULL OR char_length(profile_path_pattern) >= 3 AND char_length(profile_path_pattern) <= 200);
ALTER TABLE private."net_it_seed1_index_sources" ADD CONSTRAINT "net_it_seed1_index_sources_source_kind_check" CHECK (source_kind = ANY (ARRAY['association'::text, 'trade_fair'::text, 'certification_list'::text, 'consortium'::text, 'public_register'::text, 'other'::text]));
ALTER TABLE private."net_it_seed1_index_sources" ADD CONSTRAINT "net_it_seed1_index_sources_source_url_check" CHECK (source_url ~* '^https://[^[:space:]]+$'::text AND char_length(source_url) <= 2000);
ALTER TABLE private."net_it_seed1_index_sources" ADD CONSTRAINT "net_it_seed1_index_sources_source_url_key" UNIQUE (source_url);
ALTER TABLE private."net_it_seed1_index_sources" ENABLE ROW LEVEL SECURITY;
ALTER TABLE private."net_it_seed1_index_sources" OWNER TO postgres;
REVOKE ALL ON private."net_it_seed1_index_sources" FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE private."net_it_seed1_domains" (
  "domain" text NOT NULL,
  "proposed_url" text NOT NULL,
  "source_id" uuid NOT NULL,
  "evidence_url" text NOT NULL,
  "status" text DEFAULT 'staged'::text NOT NULL,
  "run_id" uuid,
  "attempts" integer DEFAULT 0 NOT NULL,
  "detail" text,
  "staged_at" timestamp with time zone DEFAULT now() NOT NULL,
  "claimed_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE private."net_it_seed1_domains" ADD CONSTRAINT "net_it_seed1_domains_attempts_check" CHECK (attempts >= 0 AND attempts <= 10);
ALTER TABLE private."net_it_seed1_domains" ADD CONSTRAINT "net_it_seed1_domains_detail_check" CHECK (detail IS NULL OR char_length(detail) <= 300);
ALTER TABLE private."net_it_seed1_domains" ADD CONSTRAINT "net_it_seed1_domains_domain_check" CHECK (domain = lower(domain) AND domain ~ '^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?[.][a-z]{2,24}$'::text);
ALTER TABLE private."net_it_seed1_domains" ADD CONSTRAINT "net_it_seed1_domains_evidence_url_check" CHECK (char_length(evidence_url) <= 2000);
ALTER TABLE private."net_it_seed1_domains" ADD CONSTRAINT "net_it_seed1_domains_pkey" PRIMARY KEY (domain);
ALTER TABLE private."net_it_seed1_domains" ADD CONSTRAINT "net_it_seed1_domains_proposed_url_check" CHECK (proposed_url ~* '^https://'::text AND char_length(proposed_url) <= 2000);
ALTER TABLE private."net_it_seed1_domains" ADD CONSTRAINT "net_it_seed1_domains_run_id_fkey" FOREIGN KEY (run_id) REFERENCES network_company_discovery_runs(id);
ALTER TABLE private."net_it_seed1_domains" ADD CONSTRAINT "net_it_seed1_domains_source_id_fkey" FOREIGN KEY (source_id) REFERENCES private.net_it_seed1_index_sources(id);
ALTER TABLE private."net_it_seed1_domains" ADD CONSTRAINT "net_it_seed1_domains_status_check" CHECK (status = ANY (ARRAY['staged'::text, 'claimed'::text, 'candidate'::text, 'no_candidate'::text, 'not_italian'::text, 'unreachable'::text, 'error'::text]));
CREATE INDEX net_it_seed1_domains_status_time ON private.net_it_seed1_domains USING btree (status, staged_at);
CREATE INDEX net_it_seed1_domains_run ON private.net_it_seed1_domains USING btree (run_id);
ALTER TABLE private."net_it_seed1_domains" ENABLE ROW LEVEL SECURITY;
ALTER TABLE private."net_it_seed1_domains" OWNER TO postgres;
REVOKE ALL ON private."net_it_seed1_domains" FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE private."net_it_overture_provenance" (
  "source_id" uuid NOT NULL,
  "domain" text NOT NULL,
  "overture_gers_id" uuid NOT NULL,
  "dataset_release" text NOT NULL,
  "source_license" text NOT NULL,
  "regional_bucket" text,
  "place_taxonomy" text,
  "source_audit_url" text NOT NULL,
  "recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE private."net_it_overture_provenance" ADD CONSTRAINT "net_it_overture_domain_check" CHECK (domain ~ '^[a-z0-9][a-z0-9.-]*[.][a-z]{2,24}$'::text);
ALTER TABLE private."net_it_overture_provenance" ADD CONSTRAINT "net_it_overture_license_check" CHECK (source_license = ANY (ARRAY['CDLA-Permissive-2.0'::text, 'Apache-2.0'::text, 'CC0-1.0'::text]));
ALTER TABLE private."net_it_overture_provenance" ADD CONSTRAINT "net_it_overture_provenance_pk" PRIMARY KEY (source_id, domain);
ALTER TABLE private."net_it_overture_provenance" ADD CONSTRAINT "net_it_overture_provenance_source_id_fkey" FOREIGN KEY (source_id) REFERENCES private.net_it_seed1_index_sources(id) ON DELETE RESTRICT;
ALTER TABLE private."net_it_overture_provenance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE private."net_it_overture_provenance" OWNER TO postgres;
REVOKE ALL ON private."net_it_overture_provenance" FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON private."net_it_overture_provenance" TO service_role;

CREATE TABLE private."network_web_research_seeds" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "country_code" text NOT NULL,
  "canonical_domain" text NOT NULL,
  "display_name" text NOT NULL,
  "proposed_role" text NOT NULL,
  "source_url" text NOT NULL,
  "source_summary" text NOT NULL,
  "source_kind" text DEFAULT 'first_party_web'::text NOT NULL,
  "review_lane" text DEFAULT 'web_profile_review_pending'::text NOT NULL,
  "claim_status" text DEFAULT 'unclaimed'::text NOT NULL,
  "verification_status" text DEFAULT 'web_sourced_unverified'::text NOT NULL,
  "publication_status" text DEFAULT 'not_published'::text NOT NULL,
  "research_id" text NOT NULL,
  "batch_key" text NOT NULL,
  "first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE private."network_web_research_seeds" ADD CONSTRAINT "network_web_research_seeds_canonical_domain_check" CHECK (canonical_domain ~ '^[a-z0-9][a-z0-9.-]*[.][a-z]{2,24}$'::text AND canonical_domain !~~ '%..%'::text);
ALTER TABLE private."network_web_research_seeds" ADD CONSTRAINT "network_web_research_seeds_claim_status_check" CHECK (claim_status = ANY (ARRAY['unclaimed'::text, 'claim_pending'::text, 'claimed'::text]));
ALTER TABLE private."network_web_research_seeds" ADD CONSTRAINT "network_web_research_seeds_country_code_check" CHECK (country_code ~ '^[A-Z]{2}$'::text);
ALTER TABLE private."network_web_research_seeds" ADD CONSTRAINT "network_web_research_seeds_country_domain_unique" UNIQUE (country_code, canonical_domain);
ALTER TABLE private."network_web_research_seeds" ADD CONSTRAINT "network_web_research_seeds_display_name_check" CHECK (length(btrim(display_name)) >= 3 AND length(btrim(display_name)) <= 255);
ALTER TABLE private."network_web_research_seeds" ADD CONSTRAINT "network_web_research_seeds_never_published" CHECK (publication_status <> 'published'::text);
ALTER TABLE private."network_web_research_seeds" ADD CONSTRAINT "network_web_research_seeds_pkey" PRIMARY KEY (id);
ALTER TABLE private."network_web_research_seeds" ADD CONSTRAINT "network_web_research_seeds_proposed_role_check" CHECK (proposed_role = ANY (ARRAY['producer'::text, 'trader_distributor'::text, 'processor_service_provider'::text, 'end_user'::text]));
ALTER TABLE private."network_web_research_seeds" ADD CONSTRAINT "network_web_research_seeds_publication_status_check" CHECK (publication_status = ANY (ARRAY['not_published'::text, 'withheld'::text, 'published'::text]));
ALTER TABLE private."network_web_research_seeds" ADD CONSTRAINT "network_web_research_seeds_research_id_key" UNIQUE (research_id);
ALTER TABLE private."network_web_research_seeds" ADD CONSTRAINT "network_web_research_seeds_source_summary_check" CHECK (length(btrim(source_summary)) >= 25 AND length(btrim(source_summary)) <= 1000);
ALTER TABLE private."network_web_research_seeds" ADD CONSTRAINT "network_web_research_seeds_source_url_check" CHECK (source_url ~ '^https://[^[:space:]<>]+$'::text AND length(source_url) <= 2000);
ALTER TABLE private."network_web_research_seeds" ENABLE ROW LEVEL SECURITY;
ALTER TABLE private."network_web_research_seeds" OWNER TO postgres;
REVOKE ALL ON private."network_web_research_seeds" FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON private."network_web_research_seeds" TO service_role;

CREATE TABLE private."net_ro_overture_leads" (
  "dataset_release" text NOT NULL,
  "canonical_domain" text NOT NULL,
  "gers_id" uuid NOT NULL,
  "place_label" text NOT NULL,
  "place_category" text NOT NULL,
  "source_dataset" text NOT NULL,
  "source_license" text NOT NULL,
  "source_audit_url" text NOT NULL,
  "website_url" text NOT NULL,
  "observed_lon" numeric(9,6) NOT NULL,
  "observed_lat" numeric(9,6) NOT NULL,
  "confidence" numeric(4,3) NOT NULL,
  "state" text NOT NULL,
  "first_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE private."net_ro_overture_leads" ADD CONSTRAINT "net_ro_overture1_country_bbox" CHECK (observed_lon >= 20.0 AND observed_lon <= 30.3 AND observed_lat >= 43.5 AND observed_lat <= 48.4);
ALTER TABLE private."net_ro_overture_leads" ADD CONSTRAINT "net_ro_overture1_domain" CHECK (canonical_domain ~ '^[a-z0-9][a-z0-9.-]*[.][a-z]{2,24}$'::text AND canonical_domain !~ '[.][.]'::text);
ALTER TABLE private."net_ro_overture_leads" ADD CONSTRAINT "net_ro_overture1_evidence" CHECK (source_license = 'CDLA-Permissive-2.0'::text AND confidence >= 0.75 AND confidence <= 1.0 AND website_url ~ '^https://'::text AND source_audit_url ~ '^https://'::text AND char_length(place_label) >= 3 AND char_length(place_label) <= 180);
ALTER TABLE private."net_ro_overture_leads" ADD CONSTRAINT "net_ro_overture1_gers_unique" UNIQUE (dataset_release, gers_id);
ALTER TABLE private."net_ro_overture_leads" ADD CONSTRAINT "net_ro_overture1_pk" PRIMARY KEY (dataset_release, canonical_domain);
ALTER TABLE private."net_ro_overture_leads" ADD CONSTRAINT "net_ro_overture_leads_state_check" CHECK (state = ANY (ARRAY['needs_first_party'::text, 'already_in_queue'::text, 'already_published'::text, 'suppressed'::text]));
ALTER TABLE private."net_ro_overture_leads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE private."net_ro_overture_leads" OWNER TO postgres;
REVOKE ALL ON private."net_ro_overture_leads" FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON private."net_ro_overture_leads" TO service_role;

CREATE VIEW private."net_pipeline1b2k_bulk_intake_queue" WITH (security_invoker=true) AS
WITH leads AS (
         SELECT l.id AS lead_id,
            l.company_name,
            l.canonical_domain,
            l.evidence_url,
            l.status AS lead_status,
            lower(regexp_replace(TRIM(BOTH FROM l.canonical_domain), '^www[.]'::text, ''::text)) AS domain,
            lower(regexp_replace(split_part(regexp_replace(TRIM(BOTH FROM l.evidence_url), '^https?://'::text, ''::text), '/'::text, 1), '^www[.]'::text, ''::text)) AS source_host
           FROM network_core_target_leads l
        ), checks AS (
         SELECT l.lead_id,
            l.company_name,
            l.canonical_domain,
            l.evidence_url,
            l.lead_status,
            l.domain,
            l.source_host,
            (EXISTS ( SELECT 1
                   FROM network_companies n
                  WHERE lower(regexp_replace(COALESCE(n.website_domain, ''::text), '^www[.]'::text, ''::text)) = l.domain)) AS in_network,
            (EXISTS ( SELECT 1
                   FROM network_company_discovery_candidates d
                  WHERE lower(regexp_replace(COALESCE(d.canonical_domain, ''::text), '^www[.]'::text, ''::text)) = l.domain)) AS in_discovery
           FROM leads l
        )
 SELECT lead_id,
    company_name,
    canonical_domain,
    evidence_url,
    lead_status,
        CASE
            WHEN COALESCE(TRIM(BOTH FROM company_name), ''::text) = ''::text OR COALESCE(TRIM(BOTH FROM domain), ''::text) = ''::text OR COALESCE(TRIM(BOTH FROM evidence_url), ''::text) = ''::text THEN 'missing_fields'::text
            WHEN in_network THEN 'network_domain_collision'::text
            WHEN in_discovery THEN 'discovery_domain_collision'::text
            WHEN evidence_url !~* '^https://'::text THEN 'non_https_evidence'::text
            WHEN domain <> source_host AND "right"(source_host, length(domain) + 1) <> ('.'::text || domain) THEN 'external_source'::text
            WHEN lower(TRIM(BOTH FROM company_name)) ~ '^[[:alnum:]]+(srl|spa)[.]$'::text THEN 'malformed_name'::text
            ELSE 'technical_prefilter_pass_rights_pending'::text
        END AS classification
   FROM checks;
ALTER VIEW private."net_pipeline1b2k_bulk_intake_queue" OWNER TO postgres;
REVOKE ALL ON private."net_pipeline1b2k_bulk_intake_queue" FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE private."net_pipeline1b2l_source_rights" (
  "domain" text NOT NULL,
  "decision" text DEFAULT 'pending'::text NOT NULL,
  "evidence_url" text,
  "rationale" text,
  "reviewed_by" uuid,
  "reviewed_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE private."net_pipeline1b2l_source_rights" ADD CONSTRAINT "net_pipeline1b2l_source_rights_decision_check" CHECK (decision = ANY (ARRAY['pending'::text, 'allowed_minimal'::text, 'blocked'::text]));
ALTER TABLE private."net_pipeline1b2l_source_rights" ADD CONSTRAINT "net_pipeline1b2l_source_rights_pkey" PRIMARY KEY (domain);
ALTER TABLE private."net_pipeline1b2l_source_rights" ADD CONSTRAINT "net_pipeline1b2l_source_rights_reviewed_by_fkey" FOREIGN KEY (reviewed_by) REFERENCES auth.users(id);
ALTER TABLE private."net_pipeline1b2l_source_rights" ADD CONSTRAINT "rights_decision_proof" CHECK (decision <> 'allowed_minimal'::text OR evidence_url ~* '^https://'::text AND length(TRIM(BOTH FROM COALESCE(rationale, ''::text))) >= 12 AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL);
ALTER TABLE private."net_pipeline1b2l_source_rights" OWNER TO postgres;
REVOKE ALL ON private."net_pipeline1b2l_source_rights" FROM PUBLIC, anon, authenticated, service_role;

CREATE VIEW private."net_pipeline1b2l_bulk_qualification" WITH (security_invoker=true) AS
SELECT q.lead_id,
    q.company_name,
    q.canonical_domain,
    q.evidence_url,
    q.classification,
        CASE
            WHEN q.classification <> 'technical_prefilter_pass_rights_pending'::text THEN 'technical_hold'::text
            WHEN r.decision = 'blocked'::text THEN 'rights_blocked'::text
            WHEN r.decision = 'allowed_minimal'::text AND r.reviewed_by IS NOT NULL AND r.reviewed_at IS NOT NULL THEN 'source_rights_pass_identity_pending'::text
            ELSE 'rights_evidence_pending'::text
        END AS qualification,
    r.decision AS rights_decision,
    r.evidence_url AS rights_evidence_url
   FROM private.net_pipeline1b2k_bulk_intake_queue q
     LEFT JOIN private.net_pipeline1b2l_source_rights r ON r.domain = lower(regexp_replace(TRIM(BOTH FROM q.canonical_domain), '^www[.]'::text, ''::text));
ALTER VIEW private."net_pipeline1b2l_bulk_qualification" OWNER TO postgres;
REVOKE ALL ON private."net_pipeline1b2l_bulk_qualification" FROM PUBLIC, anon, authenticated, service_role;

CREATE VIEW private."netfast_public_visible_records" WITH (security_barrier=true) AS
SELECT id,
    domain,
    company_name,
    website_url,
    source_url,
    role_key,
    created_at,
    origin,
    finished_only
   FROM private.netfast_discovered_records
  WHERE false;
ALTER VIEW private."netfast_public_visible_records" OWNER TO postgres;
REVOKE ALL ON private."netfast_public_visible_records" FROM PUBLIC, anon, authenticated, service_role;


-- Preserve original object and column descriptions.
COMMENT ON COLUMN private."net_it_seed1_index_sources"."profile_path_pattern" IS E'Optional regex (Python re syntax) matched against path?query of same-site profile links for the two-level harvest; NULL = generic heuristic.';
COMMENT ON VIEW private."netfast_public_visible_records" IS E'Network Free/Pro published-only policy. No provisional profile is public; source research remains in private.netfast_discovered_records.';
