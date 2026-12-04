-- Disposable local test only; never load into a deployed database.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA private;
GRANT USAGE ON SCHEMA public,private TO service_role;
CREATE TABLE private.network_web_research_seeds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), country_code text NOT NULL,
  canonical_domain text NOT NULL, display_name text NOT NULL, proposed_role text NOT NULL,
  source_url text NOT NULL, source_summary text NOT NULL DEFAULT 'Synthetic private test seed',
  source_kind text NOT NULL DEFAULT 'overture_places', review_lane text NOT NULL DEFAULT 'test',
  claim_status text NOT NULL DEFAULT 'unclaimed',verification_status text NOT NULL DEFAULT 'web_sourced_unverified',
  publication_status text NOT NULL DEFAULT 'not_published' CHECK(publication_status<>'published'),
  research_id text NOT NULL UNIQUE,batch_key text NOT NULL DEFAULT 'fixture',
  first_seen_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(country_code,canonical_domain)
);
CREATE TABLE public.network_companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),legal_name text NOT NULL,
  country_code text NOT NULL,website_url text,website_domain text,description text,
  publication_status text NOT NULL,claimed_status text NOT NULL DEFAULT 'unclaimed',
  verification_status text NOT NULL DEFAULT 'unverified',created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE TABLE public.network_netfast3_suppressed_domains(domain text PRIMARY KEY);
CREATE TABLE public.network_company_roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),canonical_key text UNIQUE,status text);
INSERT INTO public.network_company_roles(canonical_key,status) VALUES
 ('producer','active'),('processor_service_provider','active'),('trader_distributor','active'),('end_user','active');
CREATE TABLE public.network_data_assertions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entity_type text,entity_id uuid,field_path text,
  asserted_value jsonb,source_type text,source_reference text,ownership_type text,asserted_by uuid,
  confidence numeric,review_state text
);
CREATE TABLE public.network_company_role_assignments (
  company_id uuid,role_id uuid,is_primary boolean,source_assertion_id uuid
);
CREATE TABLE private.network_ro14c_publication_links (
  research_id text PRIMARY KEY,seed_id uuid UNIQUE,company_id uuid UNIQUE,
  published_source_url text,publication_wave text,published_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE ON ALL TABLES IN SCHEMA public,private TO service_role;
-- Evidence register and publisher are loaded from their existing real migrations
-- (20261119010500 and 20261119011000), not stubbed for this test.

-- Disposable auth.role stub for the existing service-only Overture RPC.
CREATE SCHEMA auth;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
GRANT USAGE ON SCHEMA auth TO service_role;
