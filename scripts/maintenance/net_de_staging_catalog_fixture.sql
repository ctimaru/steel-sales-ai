-- Synthetic minimal staging-equivalent schema. No rows from production.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA private;
CREATE SCHEMA auth;
CREATE SCHEMA supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY, name text, statements text[]);
CREATE TABLE auth.users (
  id uuid PRIMARY KEY
);
CREATE TABLE private.netfast_discovered_records (
  id uuid,
  domain text,
  company_name text,
  website_url text,
  source_url text,
  role_key text,
  created_at timestamp with time zone,
  origin text,
  finished_only boolean
);
CREATE TABLE public.network_companies (
  website_domain text,
  country_code text
);
CREATE TABLE public.network_company_discovery_candidates (
  canonical_domain text
);
CREATE TABLE public.network_company_discovery_runs (
  id uuid PRIMARY KEY
);
CREATE TABLE public.network_core_target_leads (
  id uuid,
  company_name text,
  canonical_domain text,
  evidence_url text,
  status text
);
CREATE TABLE public.network_netfast3_suppressed_domains (
  domain text
);
CREATE TABLE public.network_netcov2b_domain_permissions (
  domain text,
  revoked_at timestamp with time zone
);
CREATE TABLE public.network_discovery_domain_leads (
  domain text
);
CREATE TABLE public.network_bulk_intake_rows (
  website_domain text
);
CREATE TABLE public.network_netfast2_structured_entities (
  domain text
);
CREATE TABLE public.network_netfast3_entities (
  domain text
);
CREATE TABLE private.netdata1eu_trader_research (
  domain text
);
CREATE TABLE public.network_netfast3b_cordis_research (
  website_domain text
);
