-- Disposable PG17 fixture only, no hosted connection.
CREATE SCHEMA private;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE private.net_it_seed1_index_sources(
 id uuid PRIMARY KEY, source_url text NOT NULL, enabled boolean NOT NULL,
 added_by uuid, source_kind text, max_links integer, last_result jsonb);
CREATE TABLE private.net_it_seed1_domains(
 domain text PRIMARY KEY, proposed_url text, source_id uuid, evidence_url text,
 status text NOT NULL DEFAULT 'staged', staged_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE private.net_it_overture_provenance(
 source_id uuid, domain text, overture_gers_id uuid, dataset_release text,
 source_license text, regional_bucket text, place_taxonomy text, source_audit_url text,
 PRIMARY KEY(source_id,domain));
CREATE TABLE public.network_companies(website_domain text);
CREATE TABLE public.network_company_discovery_candidates(canonical_domain text);
CREATE TABLE private.network_web_research_seeds(canonical_domain text);
CREATE TABLE public.network_netfast3_suppressed_domains(domain text);
CREATE TABLE private.test_policy(active boolean);
INSERT INTO private.test_policy VALUES(true);
CREATE FUNCTION private.net_it_seed1_policy_active() RETURNS boolean LANGUAGE sql STABLE
 AS $$ SELECT active FROM private.test_policy $$;
INSERT INTO private.net_it_seed1_index_sources VALUES(
 '11111111-1111-4111-8111-111111111111',
 'https://docs.overturemaps.org/guides/places/#sss-autofeed-v1',true,
 '22222222-2222-4222-8222-222222222222','other',250,NULL);
CREATE TABLE private.test_baseline(def text, cap integer);
