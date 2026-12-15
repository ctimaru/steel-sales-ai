-- Isolated synthetic PostgreSQL fixture only; no real Network rows or credentials.
CREATE SCHEMA private;
CREATE SCHEMA auth;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
GRANT USAGE ON SCHEMA private,auth TO service_role;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
$$;
CREATE TABLE private.net_it_seed1_policy(singleton boolean,enabled boolean,expires_at timestamptz,daily_crawl_cap int);
INSERT INTO private.net_it_seed1_policy VALUES(true,true,now()+interval '1 day',5000);
CREATE FUNCTION private.net_it_seed1_policy_active() RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT enabled AND expires_at>now() FROM private.net_it_seed1_policy WHERE singleton
$$;
CREATE FUNCTION private.net_it_legal_name_quality_ok(text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT length($1)>0
$$;
CREATE TABLE public.network_company_discovery_runs(id uuid,governance_status text,terms_status text,database_rights_status text);
CREATE TABLE public.network_company_discovery_candidates(id uuid,run_id uuid,canonical_domain text,source_url text,website_url text,legal_name text,quality_flags text[],role_keys text[],vat_id text,country_code text,review_status text,governance_status text,personal_data_detected boolean,personal_data_fields text[],match_company_id uuid,promoted_company_id uuid,match_signals jsonb);
CREATE TABLE private.net_it_seed1_domains(domain text,status text,source_id uuid,claimed_at timestamptz);
CREATE TABLE private.net_it_seed1_index_sources(id uuid,enabled boolean,source_url text,source_kind text,added_by uuid);
CREATE TABLE private.net_it_overture_provenance(domain text,source_id uuid,source_license text);
CREATE TABLE private.net_it_auto2_discards(candidate_id uuid,reason text);
CREATE TABLE private.net_it_auto2_evidence(id uuid,candidate_id uuid,reviewed_at timestamptz,reviewer_version text,verdict text,reason_codes text[],page_evidence_hash text,source_rights_state text);
CREATE TABLE private.net_it_overture4_recovery_attempts(candidate_id uuid);
CREATE TABLE private.net_it_mass11c_recovery_attempts(candidate_id uuid);
CREATE TABLE private.net_it_mass11g_recovery_attempts(candidate_id uuid);
CREATE TABLE public.network_companies(website_domain text,vat_id text,country_code text,legal_name text);
CREATE TABLE public.network_netfast3_suppressed_domains(domain text);
INSERT INTO public.network_company_discovery_runs VALUES(md5('run')::uuid,'unreviewed','unknown','unknown');
INSERT INTO private.net_it_seed1_index_sources VALUES(md5('source')::uuid,true,'https://docs.overturemaps.org/guides/places/#sss-autofeed-v1','other',md5('owner')::uuid);
INSERT INTO public.network_company_discovery_candidates
SELECT md5('candidate'||i)::uuid,md5('run')::uuid,'fixture'||i||'.example',
       'https://fixture'||i||'.example/legal','https://fixture'||i||'.example/',
       'Fixture '||i||' Srl',ARRAY['identity_no_legal_suffix'],ARRAY['processor'],NULL,
       'IT','pending_review','unreviewed',false,ARRAY[]::text[],NULL,NULL,'[]'::jsonb
FROM generate_series(1,18) i;
INSERT INTO private.net_it_seed1_domains SELECT canonical_domain,'candidate',md5('source')::uuid,NULL FROM public.network_company_discovery_candidates;
INSERT INTO private.net_it_overture_provenance SELECT canonical_domain,md5('source')::uuid,'CDLA-Permissive-2.0' FROM public.network_company_discovery_candidates;
INSERT INTO private.net_it_auto2_discards SELECT id,'no_company_on_site' FROM public.network_company_discovery_candidates;
INSERT INTO private.net_it_auto2_evidence SELECT md5('evidence'||i)::uuid,md5('candidate'||i)::uuid,now()+i*interval '1 second','net-it-auto2-firstparty-v4','needs_human',ARRAY['no_company_name_on_site'],repeat('a',64),'unknown' FROM generate_series(1,18) i;
INSERT INTO public.network_netfast3_suppressed_domains VALUES('fixture18.example');
UPDATE public.network_company_discovery_candidates SET personal_data_detected=true WHERE canonical_domain='fixture17.example';
INSERT INTO private.net_it_mass11g_recovery_attempts VALUES(md5('candidate16')::uuid);
INSERT INTO private.net_it_auto2_evidence VALUES(md5('blocked')::uuid,md5('candidate15')::uuid,now()+interval '1 minute','net-it-auto2-firstparty-v4','blocked',ARRAY['restricted'],repeat('a',64),'unknown');
