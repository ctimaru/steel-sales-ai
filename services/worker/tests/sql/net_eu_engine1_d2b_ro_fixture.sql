-- Disposable extension of the actual RO native fixture. Only the missing
-- cross-catalog column contracts are added; no native functions stubbed.
CREATE TABLE private.net_pipeline1b2l_source_rights (domain text);
CREATE TABLE public.network_netcov2b_domain_permissions (domain text, revoked_at timestamptz);
CREATE TABLE public.network_company_discovery_candidates (canonical_domain text);
CREATE TABLE public.network_discovery_domain_leads (domain text);
CREATE TABLE public.network_bulk_intake_rows (website_domain text);
CREATE TABLE public.network_core_target_leads (canonical_domain text);
CREATE TABLE private.net_it_seed1_domains (domain text);
CREATE TABLE private.net_pipeline1b2k_bulk_intake_queue (canonical_domain text);
CREATE TABLE private.net_pipeline1b2l_bulk_qualification (canonical_domain text);
CREATE TABLE public.network_netfast2_structured_entities (domain text);
CREATE TABLE public.network_netfast3_entities (domain text);
CREATE TABLE private.netfast_public_visible_records (domain text);
CREATE TABLE private.netfast_discovered_records (domain text);
CREATE TABLE private.netdata1eu_trader_research (domain text);
CREATE TABLE public.network_netfast3b_cordis_research (website_domain text);
CREATE TABLE private.net_it_overture_provenance (domain text,overture_gers_id text);
