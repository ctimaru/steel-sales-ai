-- Disposable PG17 fixture only. Four exact staging table definitions from
-- net_de_staging_catalog_restore.sql, blob 86f8d9777a36e22b1a1dbca3182240bb623ca46d.
-- Other registries are local structural stubs; no production data.
CREATE SCHEMA private;
CREATE SCHEMA auth;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
GRANT USAGE ON SCHEMA private TO authenticated,service_role;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE public.network_company_discovery_runs(id uuid PRIMARY KEY);
CREATE TABLE public.network_companies(website_domain text);
CREATE TABLE public.network_company_discovery_candidates(canonical_domain text);
CREATE TABLE public.network_netfast3_suppressed_domains(domain text);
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
