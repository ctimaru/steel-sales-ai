-- SUPER-AI1.B.2.A.2: staging-only reader baseline candidate.
-- NOT registered in OPS1. Never run through ordinary db push or outside protected target/PLAN checks.
-- Existing base relations are never modified. The caller must own the outer
-- transaction and verify the actual target separately before any future PLAN.
SET LOCAL search_path TO pg_catalog, public;
DO $preflight$
BEGIN
  IF current_database() <> 'postgres' OR session_user <> 'postgres'
     OR current_user <> 'postgres' OR pg_is_in_recovery()
     OR to_regclass('supabase_migrations.schema_migrations') IS NULL
  THEN RAISE EXCEPTION 'staging recovery target precondition failed'; END IF;
  IF EXISTS (SELECT 1 FROM (VALUES ('20261205114850','net_it_autofeed5_phase1'),('20261205133136','company_identity_b6b1_staging_baseline'),('20261205160618','net_it_autofeed5_staging_baseline')) a(version,name)
     LEFT JOIN supabase_migrations.schema_migrations h ON h.version=a.version
     WHERE h.name IS DISTINCT FROM a.name)
  THEN RAISE EXCEPTION 'staging recovery anchors missing'; END IF;
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version IN ('20261113104500','20261113132436','20261116101319','20261116112000','20261116112156','20261116123000','20261116123551','20261116143221','20261116145000','20261116174500','20261118125631','20261118133147','20261118141751','20261118153435','20261118190000','20261118193000','20261119013000','20261119030000','20261119084145','20261119093000','20261119115904','20261123164126','20261123171014','20261123180000','20261123190000'))
  THEN RAISE EXCEPTION 'historical writer overlap; reconcile'; END IF;
  IF current_user <> 'postgres' OR session_user <> 'postgres' THEN RAISE EXCEPTION 'owner context required'; END IF;
  IF NOT has_schema_privilege('authenticated','private','USAGE') THEN RAISE EXCEPTION 'private schema usage missing'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(ARRAY['private.network_producer_catalog_links','private.network_producer_technical_claims','private.network_producer_auto1_sources','private.network_producer_auto1_candidates','private.network_producer_auto1_product_pages','private.network_producer_structured_facts','private.network_producer_structured_fact_events','private.network_producer_pdf_size_rows','private.net_eu_tubifici1_identity_evidence','private.net_eu_tubifici1_manufacturing_proofs','private.net_eu_tubifici1_publication_ledger','private.net_eu_tubifici1_d5_operator_sources']) n WHERE to_regclass(n) IS NOT NULL)
     OR EXISTS (SELECT 1 FROM unnest(ARRAY['private.netpro1b_europe_country(text)','private.netpro1b_module_role(text)','private.netpro1b_allowed_for(uuid,text,text)','private.netpro1b_access_state_impl(uuid)','private.netpro1b_scoped_directory_impl(uuid,text,text,text,integer,integer)','private.netproducers2_norm_standard(text)','private.netproducers2_norm_value(text,text)','private.netproducers2_evidence_impl(text)','private.netproducers2_directory_impl(uuid,text,text,text[],text[],text[],text,boolean,boolean,text,integer,integer)','private.netproducers1_technical_claims_impl(uuid,uuid[])','private.net_eu_tubifici1_c2_factory_claims_impl(uuid,text,uuid[])','private.net_eu_tubifici1_d5d_technical_claims_impl(uuid,text,uuid[])','private.netproducers1_catalog_index_impl(uuid,uuid[])','private.netproducers1_structure_dimension(text)','private.netproducers1_structured_sync_claim(uuid)','private.netproducers1_structured_claim_trigger()','private.netproducers1_structured_events_immutable()','public.netpro1b_access_state(uuid)','public.netpro1b_scoped_directory(uuid,text,text,text,integer,integer)','public.netproducers2_directory(uuid,text,text,text[],text[],text[],text,boolean,boolean,text,integer,integer)','public.netproducers1_technical_claims(uuid,uuid[])','public.net_eu_tubifici1_d5d_technical_claims(uuid,text,uuid[])','public.netproducers1_catalog_index(uuid,uuid[])']) n WHERE to_regprocedure(n) IS NOT NULL)
     THEN RAISE EXCEPTION 'recovery object collision; reconcile'; END IF;
  IF EXISTS (SELECT 1 FROM (VALUES ('auth.uid()','cdef18c69c4f4cbbced2eaf81e628b49'),('private.is_platform_superadmin()','ffb06535df004d784f6b6f582773bb8f'),('private.pa1_3_network_access_allowed_for(uuid)','55a1fb7056ee7f36826fdb9b2fb4ed03')) e(signature,body_md5)
    LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
    WHERE md5(p.prosrc) IS DISTINCT FROM e.body_md5)
    THEN RAISE EXCEPTION 'authorization helper drift'; END IF;
  IF EXISTS (SELECT 1 FROM (VALUES ('public.network_companies','archived_at','timestamp with time zone',false),('public.network_companies','country_code','text',true),('public.network_companies','id','uuid',true),('public.network_companies','legal_name','text',true),('public.network_companies','publication_status','text',true),('public.network_companies','trading_name','text',false),('public.network_companies','website_domain','text',false),('public.network_companies','website_url','text',false),('public.network_company_discovery_candidates','id','uuid',true),('public.network_company_discovery_runs','id','uuid',true),('public.network_company_products','company_id','uuid',true),('public.network_company_products','product_family_id','uuid',true),('public.network_company_products','relationship_type','text',true),('public.network_company_role_assignments','company_id','uuid',true),('public.network_company_role_assignments','role_id','uuid',true),('public.network_company_roles','canonical_key','text',true),('public.network_company_roles','id','uuid',true),('public.network_company_roles','status','text',true),('public.network_data_assertions','asserted_value','jsonb',true),('public.network_data_assertions','captured_at','timestamp with time zone',true),('public.network_data_assertions','entity_id','uuid',true),('public.network_data_assertions','entity_type','text',true),('public.network_data_assertions','field_path','text',true),('public.network_data_assertions','id','uuid',true),('public.network_data_assertions','ownership_type','text',true),('public.network_data_assertions','review_state','text',true),('public.network_data_assertions','source_reference','text',true),('public.network_data_assertions','source_type','text',true),('public.network_facilities','archived_at','timestamp with time zone',false),('public.network_facilities','company_id','uuid',true),('public.network_facilities','country_code','text',true),('public.network_facilities','publication_status','text',true),('public.network_facilities','region','text',false),('public.network_product_families','canonical_key','text',true),('public.network_product_families','id','uuid',true),('public.network_product_families','status','text',true),('public.organization_memberships','organization_id','uuid',true),('public.organization_memberships','status','text',true),('public.organization_memberships','user_id','uuid',true),('public.organization_product_entitlement_events','effective_at','timestamp with time zone',true),('public.organization_product_entitlement_events','event_order','bigint',true),('public.organization_product_entitlement_events','event_type','text',true),('public.organization_product_entitlement_events','expires_at','timestamp with time zone',false),('public.organization_product_entitlement_events','organization_id','uuid',true),('public.organization_product_entitlement_events','product_key','text',true),('public.organizations','id','uuid',true),('public.organizations','onboarding_status','text',true),('public.platform_user_roles','role','text',true),('public.platform_user_roles','status','text',true),('public.platform_user_roles','user_id','uuid',true)) e(relation,column_name,expected_type,expected_notnull)
     LEFT JOIN pg_class c ON c.oid=to_regclass(e.relation)
     LEFT JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname=e.column_name AND a.attnum>0 AND NOT a.attisdropped
     WHERE c.relrowsecurity IS DISTINCT FROM true OR format_type(a.atttypid,a.atttypmod) IS DISTINCT FROM e.expected_type OR a.attnotnull IS DISTINCT FROM e.expected_notnull)
     THEN RAISE EXCEPTION 'base column or RLS drift'; END IF;
END;
$preflight$;

CREATE TABLE private.network_producer_catalog_links (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "title" text NOT NULL,
  "source_url" text NOT NULL,
  "document_type" text NOT NULL,
  "language_codes" text[] DEFAULT ARRAY['it'::text] NOT NULL,
  "edition_year" integer,
  "rights_status" text DEFAULT 'link_only'::text NOT NULL,
  "source_status" text DEFAULT 'official_link_observed'::text NOT NULL,
  "observed_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "network_producer_catalog_links_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.network_companies(id) ON DELETE CASCADE,
  CONSTRAINT "network_producer_catalog_links_company_id_source_url_key" UNIQUE (company_id, source_url),
  CONSTRAINT "network_producer_catalog_links_document_type_check" CHECK ((document_type = ANY (ARRAY['official_pdf'::text, 'official_catalog_page'::text]))),
  CONSTRAINT "network_producer_catalog_links_edition_year_check" CHECK (((edition_year >= 1990) AND (edition_year <= 2100))),
  CONSTRAINT "network_producer_catalog_links_pkey" PRIMARY KEY (id),
  CONSTRAINT "network_producer_catalog_links_rights_status_check" CHECK ((rights_status = 'link_only'::text)),
  CONSTRAINT "network_producer_catalog_links_source_status_check" CHECK ((source_status = ANY (ARRAY['official_link_observed'::text, 'unavailable'::text]))),
  CONSTRAINT "network_producer_catalog_links_source_url_check" CHECK (((source_url ~ '^https://[^[:space:]<>]+$'::text) AND (char_length(source_url) <= 1200))),
  CONSTRAINT "network_producer_catalog_links_title_check" CHECK (((char_length(title) >= 8) AND (char_length(title) <= 220)))
);

ALTER TABLE private.network_producer_catalog_links ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.network_producer_catalog_links FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE private.network_producer_technical_claims (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "product_scope" text NOT NULL,
  "claim_kind" text NOT NULL,
  "claim_value" text NOT NULL,
  "source_url" text NOT NULL,
  "source_title" text NOT NULL,
  "evidence_status" text DEFAULT 'first_party_observed'::text NOT NULL,
  "rights_status" text DEFAULT 'link_only'::text NOT NULL,
  "observed_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "network_producer_technical_cl_company_id_product_scope_clai_key" UNIQUE (company_id, product_scope, claim_kind, claim_value, source_url),
  CONSTRAINT "network_producer_technical_claims_claim_kind_check" CHECK ((claim_kind = ANY (ARRAY['manufacturing_process'::text, 'technical_standard'::text, 'steel_grade'::text, 'section_shape'::text, 'dimension_range'::text]))),
  CONSTRAINT "network_producer_technical_claims_claim_value_check" CHECK (((char_length(claim_value) >= 2) AND (char_length(claim_value) <= 200))),
  CONSTRAINT "network_producer_technical_claims_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.network_companies(id) ON DELETE CASCADE,
  CONSTRAINT "network_producer_technical_claims_evidence_status_check" CHECK ((evidence_status = ANY (ARRAY['first_party_observed'::text, 'withdrawn'::text]))),
  CONSTRAINT "network_producer_technical_claims_pkey" PRIMARY KEY (id),
  CONSTRAINT "network_producer_technical_claims_product_scope_check" CHECK (((char_length(product_scope) >= 4) AND (char_length(product_scope) <= 96))),
  CONSTRAINT "network_producer_technical_claims_rights_status_check" CHECK ((rights_status = 'link_only'::text)),
  CONSTRAINT "network_producer_technical_claims_source_title_check" CHECK (((char_length(source_title) >= 6) AND (char_length(source_title) <= 160))),
  CONSTRAINT "network_producer_technical_claims_source_url_check" CHECK (((source_url ~ '^https://[^[:space:]<>]+$'::text) AND (char_length(source_url) <= 1200)))
);

ALTER TABLE private.network_producer_technical_claims ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.network_producer_technical_claims FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX network_producer_technical_claims_company_idx ON private.network_producer_technical_claims USING btree (company_id) WHERE (evidence_status = 'first_party_observed'::text);

CREATE INDEX network_producer_technical_claims_company_kind_idx ON private.network_producer_technical_claims USING btree (company_id, claim_kind) WHERE (evidence_status = 'first_party_observed'::text);

CREATE TABLE private.network_producer_auto1_sources (
  "company_id" uuid NOT NULL,
  "canonical_domain" text NOT NULL,
  "source_url" text NOT NULL,
  "status" text DEFAULT 'queued'::text NOT NULL,
  "last_sha256" text,
  "last_etag" text,
  "last_modified" text,
  "last_checked_at" timestamp with time zone,
  "next_check_at" timestamp with time zone DEFAULT now() NOT NULL,
  "leased_until" timestamp with time zone,
  "attempt_count" integer DEFAULT 0 NOT NULL,
  "last_error" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "product_discovery_sha256" text,
  "product_discovery_at" timestamp with time zone,
  CONSTRAINT "network_producer_auto1_sources_attempt_count_check" CHECK (((attempt_count >= 0) AND (attempt_count <= 10000))),
  CONSTRAINT "network_producer_auto1_sources_canonical_domain_check" CHECK ((canonical_domain ~ '^[a-z0-9][a-z0-9.-]{2,250}$'::text)),
  CONSTRAINT "network_producer_auto1_sources_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.network_companies(id) ON DELETE CASCADE,
  CONSTRAINT "network_producer_auto1_sources_last_error_check" CHECK ((length(last_error) <= 220)),
  CONSTRAINT "network_producer_auto1_sources_last_etag_check" CHECK ((length(last_etag) <= 200)),
  CONSTRAINT "network_producer_auto1_sources_last_modified_check" CHECK ((length(last_modified) <= 200)),
  CONSTRAINT "network_producer_auto1_sources_last_sha256_check" CHECK ((last_sha256 ~ '^[a-f0-9]{64}$'::text)),
  CONSTRAINT "network_producer_auto1_sources_pkey" PRIMARY KEY (company_id),
  CONSTRAINT "network_producer_auto1_sources_product_discovery_sha256_check" CHECK ((product_discovery_sha256 ~ '^[a-f0-9]{64}$'::text)),
  CONSTRAINT "network_producer_auto1_sources_source_url_check" CHECK (((source_url ~ '^https://[^[:space:]<>]+$'::text) AND (length(source_url) <= 1200))),
  CONSTRAINT "network_producer_auto1_sources_status_check" CHECK ((status = ANY (ARRAY['queued'::text, 'leased'::text, 'processed'::text, 'unchanged'::text, 'candidate_review'::text, 'blocked'::text, 'failed'::text])))
);

ALTER TABLE private.network_producer_auto1_sources ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.network_producer_auto1_sources FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX network_producer_auto1_due_idx ON private.network_producer_auto1_sources USING btree (status, next_check_at) WHERE (status = ANY (ARRAY['queued'::text, 'unchanged'::text, 'processed'::text, 'candidate_review'::text, 'failed'::text, 'leased'::text]));

CREATE TABLE private.network_producer_auto1_candidates (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "claim_kind" text NOT NULL,
  "claim_value" text NOT NULL,
  "source_url" text NOT NULL,
  "source_sha256" text NOT NULL,
  "evidence_excerpt" text NOT NULL,
  "evidence_status" text DEFAULT 'pending_verification'::text NOT NULL,
  "observed_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "verification_reason" text,
  "verified_at" timestamp with time zone,
  "verifier_version" text,
  "evidence_level" text,
  CONSTRAINT "network_producer_auto1_candid_company_id_claim_kind_claim_v_key" UNIQUE (company_id, claim_kind, claim_value, source_url, source_sha256),
  CONSTRAINT "network_producer_auto1_candidates_claim_kind_check" CHECK ((claim_kind = ANY (ARRAY['manufacturing_process'::text, 'technical_standard'::text, 'steel_grade'::text, 'section_shape'::text, 'dimension_range'::text]))),
  CONSTRAINT "network_producer_auto1_candidates_claim_value_check" CHECK (((char_length(claim_value) >= 2) AND (char_length(claim_value) <= 160))),
  CONSTRAINT "network_producer_auto1_candidates_company_id_fkey" FOREIGN KEY (company_id) REFERENCES private.network_producer_auto1_sources(company_id) ON DELETE CASCADE,
  CONSTRAINT "network_producer_auto1_candidates_evidence_excerpt_check" CHECK (((char_length(evidence_excerpt) >= 3) AND (char_length(evidence_excerpt) <= 240))),
  CONSTRAINT "network_producer_auto1_candidates_evidence_level_check" CHECK ((evidence_level = ANY (ARRAY['source_mention_only'::text, 'insufficient'::text]))),
  CONSTRAINT "network_producer_auto1_candidates_evidence_status_check" CHECK ((evidence_status = ANY (ARRAY['pending_verification'::text, 'pending_page_verification'::text, 'rejected'::text, 'confirmed'::text]))),
  CONSTRAINT "network_producer_auto1_candidates_pkey" PRIMARY KEY (id),
  CONSTRAINT "network_producer_auto1_candidates_source_sha256_check" CHECK ((source_sha256 ~ '^[a-f0-9]{64}$'::text)),
  CONSTRAINT "network_producer_auto1_candidates_source_url_check" CHECK (((source_url ~ '^https://[^[:space:]<>]+$'::text) AND (length(source_url) <= 1200)))
);

ALTER TABLE private.network_producer_auto1_candidates ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.network_producer_auto1_candidates FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX network_producer_auto1_candidates_review_idx ON private.network_producer_auto1_candidates USING btree (evidence_status, observed_at);

CREATE TABLE private.network_producer_auto1_product_pages (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "source_url" text NOT NULL,
  "root_source_url" text NOT NULL,
  "root_sha256" text NOT NULL,
  "canonical_domain" text NOT NULL,
  "page_kind" text NOT NULL,
  "status" text DEFAULT 'queued'::text NOT NULL,
  "last_sha256" text,
  "last_etag" text,
  "last_modified" text,
  "last_checked_at" timestamp with time zone,
  "next_check_at" timestamp with time zone DEFAULT now() NOT NULL,
  "leased_until" timestamp with time zone,
  "attempt_count" integer DEFAULT 0 NOT NULL,
  "last_error" text,
  "discovered_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "detail_discovery_sha256" text,
  "detail_discovery_at" timestamp with time zone,
  CONSTRAINT "network_producer_auto1_product_pa_detail_discovery_sha256_check" CHECK ((detail_discovery_sha256 ~ '^[a-f0-9]{64}$'::text)),
  CONSTRAINT "network_producer_auto1_product_pages_attempt_count_check" CHECK (((attempt_count >= 0) AND (attempt_count <= 10000))),
  CONSTRAINT "network_producer_auto1_product_pages_company_id_fkey" FOREIGN KEY (company_id) REFERENCES private.network_producer_auto1_sources(company_id) ON DELETE CASCADE,
  CONSTRAINT "network_producer_auto1_product_pages_company_id_source_url_key" UNIQUE (company_id, source_url),
  CONSTRAINT "network_producer_auto1_product_pages_last_error_check" CHECK ((length(last_error) <= 220)),
  CONSTRAINT "network_producer_auto1_product_pages_last_etag_check" CHECK ((length(last_etag) <= 200)),
  CONSTRAINT "network_producer_auto1_product_pages_last_modified_check" CHECK ((length(last_modified) <= 200)),
  CONSTRAINT "network_producer_auto1_product_pages_last_sha256_check" CHECK ((last_sha256 ~ '^[a-f0-9]{64}$'::text)),
  CONSTRAINT "network_producer_auto1_product_pages_page_kind_check" CHECK ((page_kind = ANY (ARRAY['products'::text, 'catalog'::text, 'standards'::text]))),
  CONSTRAINT "network_producer_auto1_product_pages_pkey" PRIMARY KEY (id),
  CONSTRAINT "network_producer_auto1_product_pages_root_sha256_check" CHECK ((root_sha256 ~ '^[a-f0-9]{64}$'::text)),
  CONSTRAINT "network_producer_auto1_product_pages_source_url_check" CHECK (((source_url ~ '^https://[A-Za-z0-9.-]+/[A-Za-z0-9._~/%-]+$'::text) AND ((length(source_url) >= 14) AND (length(source_url) <= 1200)))),
  CONSTRAINT "network_producer_auto1_product_pages_status_check" CHECK ((status = ANY (ARRAY['queued'::text, 'leased'::text, 'processed'::text, 'unchanged'::text, 'candidate_review'::text, 'blocked'::text, 'failed'::text])))
);

ALTER TABLE private.network_producer_auto1_product_pages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.network_producer_auto1_product_pages FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX network_producer_auto1a3_due ON private.network_producer_auto1_product_pages USING btree (status, next_check_at) WHERE (status = ANY (ARRAY['queued'::text, 'leased'::text, 'processed'::text, 'unchanged'::text, 'candidate_review'::text, 'failed'::text]));

CREATE INDEX network_producer_auto1a3_company ON private.network_producer_auto1_product_pages USING btree (company_id);

CREATE TABLE private.network_producer_structured_facts (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "source_claim_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "product_scope" text NOT NULL,
  "kind" text NOT NULL,
  "value" text NOT NULL,
  "source_url" text NOT NULL,
  "source_title" text NOT NULL,
  "shape_code" text,
  "diameter_min_mm" numeric(9,3),
  "diameter_max_mm" numeric(9,3),
  "width_min_mm" numeric(9,3),
  "width_max_mm" numeric(9,3),
  "height_min_mm" numeric(9,3),
  "height_max_mm" numeric(9,3),
  "thickness_min_mm" numeric(9,3),
  "thickness_max_mm" numeric(9,3),
  "producer_review" text DEFAULT 'pending'::text NOT NULL,
  "visibility" text DEFAULT 'published'::text NOT NULL,
  "published_at" timestamp with time zone DEFAULT now() NOT NULL,
  "reviewed_at" timestamp with time zone,
  "reviewed_by" uuid,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "network_producer_structured_facts_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.network_companies(id),
  CONSTRAINT "network_producer_structured_facts_kind_check" CHECK ((kind = ANY (ARRAY['technical_standard'::text, 'steel_grade'::text, 'section_shape'::text, 'dimension_range'::text, 'manufacturing_process'::text]))),
  CONSTRAINT "network_producer_structured_facts_pkey" PRIMARY KEY (id),
  CONSTRAINT "network_producer_structured_facts_producer_review_check" CHECK ((producer_review = ANY (ARRAY['pending'::text, 'confirmed'::text, 'removed'::text]))),
  CONSTRAINT "network_producer_structured_facts_product_scope_check" CHECK (((length(product_scope) >= 4) AND (length(product_scope) <= 96))),
  CONSTRAINT "network_producer_structured_facts_shape_code_check" CHECK ((shape_code = ANY (ARRAY['CHS'::text, 'SHS'::text, 'RHS'::text]))),
  CONSTRAINT "network_producer_structured_facts_source_claim_id_fkey" FOREIGN KEY (source_claim_id) REFERENCES private.network_producer_technical_claims(id),
  CONSTRAINT "network_producer_structured_facts_source_claim_id_key" UNIQUE (source_claim_id),
  CONSTRAINT "network_producer_structured_facts_source_title_check" CHECK (((length(source_title) >= 6) AND (length(source_title) <= 160))),
  CONSTRAINT "network_producer_structured_facts_source_url_check" CHECK ((source_url ~ '^https://[^[:space:]<>]+$'::text)),
  CONSTRAINT "network_producer_structured_facts_value_check" CHECK (((length(value) >= 2) AND (length(value) <= 200))),
  CONSTRAINT "network_producer_structured_facts_visibility_check" CHECK ((visibility = ANY (ARRAY['published'::text, 'withdrawn'::text]))),
  CONSTRAINT "structured_dimensions_valid" CHECK ((((diameter_min_mm IS NULL) OR ((diameter_min_mm > (0)::numeric) AND (diameter_max_mm >= diameter_min_mm))) AND ((width_min_mm IS NULL) OR ((width_min_mm > (0)::numeric) AND (width_max_mm >= width_min_mm))) AND ((height_min_mm IS NULL) OR ((height_min_mm > (0)::numeric) AND (height_max_mm >= height_min_mm))) AND ((thickness_min_mm IS NULL) OR ((thickness_min_mm > (0)::numeric) AND (thickness_max_mm >= thickness_min_mm))))),
  CONSTRAINT "structured_shape_valid" CHECK ((((shape_code = 'CHS'::text) AND (width_min_mm IS NULL) AND (height_min_mm IS NULL)) OR ((shape_code = ANY (ARRAY['SHS'::text, 'RHS'::text])) AND (diameter_min_mm IS NULL)) OR ((shape_code IS NULL) AND (diameter_min_mm IS NULL) AND (width_min_mm IS NULL))))
);

ALTER TABLE private.network_producer_structured_facts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.network_producer_structured_facts FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX network_producer_structured_facts_public_idx ON private.network_producer_structured_facts USING btree (company_id, product_scope, kind) WHERE ((visibility = 'published'::text) AND (producer_review <> 'removed'::text));

CREATE TABLE private.network_producer_structured_fact_events (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "fact_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "actor_id" uuid,
  "action" text NOT NULL,
  "occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "network_producer_structured_fact_events_action_check" CHECK ((action = ANY (ARRAY['auto_published'::text, 'owner_confirmed'::text, 'owner_removed'::text, 'owner_restored'::text, 'source_withdrawn'::text]))),
  CONSTRAINT "network_producer_structured_fact_events_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.network_companies(id),
  CONSTRAINT "network_producer_structured_fact_events_fact_id_fkey" FOREIGN KEY (fact_id) REFERENCES private.network_producer_structured_facts(id),
  CONSTRAINT "network_producer_structured_fact_events_pkey" PRIMARY KEY (id)
);

ALTER TABLE private.network_producer_structured_fact_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.network_producer_structured_fact_events FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE private.network_producer_pdf_size_rows (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "source_url" text NOT NULL,
  "page" integer NOT NULL,
  "locator" text NOT NULL,
  "line_sha256" text NOT NULL,
  "extraction_basis" text NOT NULL,
  "standard" text NOT NULL,
  "shape" text NOT NULL,
  "width_mm" numeric(9,2),
  "height_mm" numeric(9,2),
  "diameter_mm" numeric(9,2),
  "thickness_mm" numeric(7,2),
  "owner_review" text DEFAULT 'pending'::text NOT NULL,
  "reviewed_at" timestamp with time zone,
  "reviewed_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "network_producer_pdf_size_row_company_id_source_url_locator_key" UNIQUE (company_id, source_url, locator),
  CONSTRAINT "network_producer_pdf_size_rows_check" CHECK ((((shape = 'CHS'::text) AND ((diameter_mm >= (1)::numeric) AND (diameter_mm <= (1500)::numeric)) AND (width_mm IS NULL) AND (height_mm IS NULL)) OR ((shape = ANY (ARRAY['SHS'::text, 'RHS'::text])) AND ((width_mm >= (1)::numeric) AND (width_mm <= (1500)::numeric)) AND ((height_mm >= (1)::numeric) AND (height_mm <= (1500)::numeric)) AND (diameter_mm IS NULL)))),
  CONSTRAINT "network_producer_pdf_size_rows_check1" CHECK (((shape <> 'SHS'::text) OR (width_mm = height_mm))),
  CONSTRAINT "network_producer_pdf_size_rows_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.network_companies(id),
  CONSTRAINT "network_producer_pdf_size_rows_extraction_basis_check" CHECK ((extraction_basis = ANY (ARRAY['official_pdf_text_index'::text, 'pypdf_page_layout'::text]))),
  CONSTRAINT "network_producer_pdf_size_rows_line_sha256_check" CHECK ((line_sha256 ~ '^[a-f0-9]{64}$'::text)),
  CONSTRAINT "network_producer_pdf_size_rows_locator_check" CHECK (((length(locator) >= 20) AND (length(locator) <= 160))),
  CONSTRAINT "network_producer_pdf_size_rows_owner_review_check" CHECK ((owner_review = ANY (ARRAY['pending'::text, 'confirmed'::text, 'removed'::text]))),
  CONSTRAINT "network_producer_pdf_size_rows_page_check" CHECK (((page >= 1) AND (page <= 100))),
  CONSTRAINT "network_producer_pdf_size_rows_pkey" PRIMARY KEY (id),
  CONSTRAINT "network_producer_pdf_size_rows_shape_check" CHECK ((shape = ANY (ARRAY['CHS'::text, 'SHS'::text, 'RHS'::text]))),
  CONSTRAINT "network_producer_pdf_size_rows_source_url_check" CHECK ((source_url ~ '^https://[^[:space:]<>]+$'::text)),
  CONSTRAINT "network_producer_pdf_size_rows_standard_check" CHECK ((standard = ANY (ARRAY['EN 10219'::text, 'EN 10210'::text, 'CATALOGUE_UNSPECIFIED'::text]))),
  CONSTRAINT "network_producer_pdf_size_rows_thickness_mm_check" CHECK (((thickness_mm IS NULL) OR ((thickness_mm >= 0.1) AND (thickness_mm <= (100)::numeric))))
);

ALTER TABLE private.network_producer_pdf_size_rows ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.network_producer_pdf_size_rows FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX netproducers_c3_pdf_rows_public_idx ON private.network_producer_pdf_size_rows USING btree (company_id, standard, shape) WHERE (owner_review <> 'removed'::text);

CREATE TABLE private.net_eu_tubifici1_identity_evidence (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "candidate_id" uuid NOT NULL,
  "run_id" uuid NOT NULL,
  "country_code" text NOT NULL,
  "reviewer_version" text NOT NULL,
  "verdict" text NOT NULL,
  "reason_codes" text[] DEFAULT '{}'::text[] NOT NULL,
  "observed_domain" text,
  "observed_name" text,
  "page_url" text,
  "page_sha256" text,
  "name_matched" boolean DEFAULT false NOT NULL,
  "source_rights_state" text DEFAULT 'unknown'::text NOT NULL,
  "confidence" numeric DEFAULT 0 NOT NULL,
  "first_checked_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_checked_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "net_eu_tubifici1_identity_evidence_candidate_id_fkey" FOREIGN KEY (candidate_id) REFERENCES public.network_company_discovery_candidates(id) ON DELETE RESTRICT,
  CONSTRAINT "net_eu_tubifici1_identity_evidence_confidence_check" CHECK (((confidence >= (0)::numeric) AND (confidence <= (1)::numeric))),
  CONSTRAINT "net_eu_tubifici1_identity_evidence_country_code_check" CHECK (((country_code ~ '^[A-Z]{2}$'::text) AND (country_code <> 'IT'::text))),
  CONSTRAINT "net_eu_tubifici1_identity_evidence_page_sha256_check" CHECK (((page_sha256 IS NULL) OR (page_sha256 ~ '^[a-f0-9]{64}$'::text))),
  CONSTRAINT "net_eu_tubifici1_identity_evidence_pkey" PRIMARY KEY (id),
  CONSTRAINT "net_eu_tubifici1_identity_evidence_reason_codes_check" CHECK ((cardinality(reason_codes) <= 20)),
  CONSTRAINT "net_eu_tubifici1_identity_evidence_reviewer_version_check" CHECK (((char_length(reviewer_version) >= 5) AND (char_length(reviewer_version) <= 80))),
  CONSTRAINT "net_eu_tubifici1_identity_evidence_run_id_fkey" FOREIGN KEY (run_id) REFERENCES public.network_company_discovery_runs(id) ON DELETE RESTRICT,
  CONSTRAINT "net_eu_tubifici1_identity_evidence_source_rights_state_check" CHECK ((source_rights_state = ANY (ARRAY['unknown'::text, 'restricts_reuse'::text]))),
  CONSTRAINT "net_eu_tubifici1_identity_evidence_verdict_check" CHECK ((verdict = ANY (ARRAY['observed_match'::text, 'insufficient'::text, 'blocked'::text])))
);

ALTER TABLE private.net_eu_tubifici1_identity_evidence ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.net_eu_tubifici1_identity_evidence FROM PUBLIC, anon, authenticated, service_role;

CREATE UNIQUE INDEX net_eu_tubifici1_evidence_idempotent ON private.net_eu_tubifici1_identity_evidence USING btree (candidate_id, reviewer_version, COALESCE(page_sha256, ''::text), verdict);

CREATE INDEX net_eu_tubifici1_evidence_candidate_checked ON private.net_eu_tubifici1_identity_evidence USING btree (candidate_id, last_checked_at DESC);

CREATE TABLE private.net_eu_tubifici1_manufacturing_proofs (
  "candidate_id" uuid NOT NULL,
  "identity_evidence_id" uuid NOT NULL,
  "factory_country_code" text NOT NULL,
  "factory_city" text,
  "process_code" text NOT NULL,
  "source_url" text NOT NULL,
  "source_kind" text NOT NULL,
  "proof_note" text NOT NULL,
  "proof_status" text NOT NULL,
  "checked_at" timestamp with time zone DEFAULT now() NOT NULL,
  "published_company_id" uuid,
  "published_at" timestamp with time zone,
  CONSTRAINT "net_eu_tubifici1_manufacturing_proof_factory_country_code_check" CHECK (((factory_country_code ~ '^[A-Z]{2}$'::text) AND (factory_country_code <> 'IT'::text))),
  CONSTRAINT "net_eu_tubifici1_manufacturing_proofs_candidate_id_fkey" FOREIGN KEY (candidate_id) REFERENCES public.network_company_discovery_candidates(id) ON DELETE RESTRICT,
  CONSTRAINT "net_eu_tubifici1_manufacturing_proofs_check" CHECK ((((published_company_id IS NULL) AND (published_at IS NULL)) OR ((published_company_id IS NOT NULL) AND (published_at IS NOT NULL)))),
  CONSTRAINT "net_eu_tubifici1_manufacturing_proofs_factory_city_check" CHECK (((factory_city IS NULL) OR ((char_length(factory_city) >= 2) AND (char_length(factory_city) <= 160)))),
  CONSTRAINT "net_eu_tubifici1_manufacturing_proofs_identity_evidence_id_fkey" FOREIGN KEY (identity_evidence_id) REFERENCES private.net_eu_tubifici1_identity_evidence(id) ON DELETE RESTRICT,
  CONSTRAINT "net_eu_tubifici1_manufacturing_proofs_pkey" PRIMARY KEY (candidate_id),
  CONSTRAINT "net_eu_tubifici1_manufacturing_proofs_process_code_check" CHECK ((process_code = ANY (ARRAY['seamless_hot_rolled'::text, 'seamless_hot_rolled_cold_drawn'::text, 'welded_longitudinal_uoe'::text, 'welded_stainless_hollow_sections'::text, 'cold_formed_tubes_profiles'::text, 'welded_steel_tubes'::text, 'group_division_unspecified'::text]))),
  CONSTRAINT "net_eu_tubifici1_manufacturing_proofs_proof_note_check" CHECK (((char_length(proof_note) >= 20) AND (char_length(proof_note) <= 600))),
  CONSTRAINT "net_eu_tubifici1_manufacturing_proofs_proof_status_check" CHECK ((proof_status = ANY (ARRAY['qualified_firstparty'::text, 'hold_group_entity'::text, 'hold_legal_identity'::text, 'hold_factory_site'::text]))),
  CONSTRAINT "net_eu_tubifici1_manufacturing_proofs_published_company_id_fkey" FOREIGN KEY (published_company_id) REFERENCES public.network_companies(id) ON DELETE RESTRICT,
  CONSTRAINT "net_eu_tubifici1_manufacturing_proofs_published_company_id_key" UNIQUE (published_company_id),
  CONSTRAINT "net_eu_tubifici1_manufacturing_proofs_source_kind_check" CHECK ((source_kind = ANY (ARRAY['first_party_html'::text, 'related_group_firstparty'::text]))),
  CONSTRAINT "net_eu_tubifici1_manufacturing_proofs_source_url_check" CHECK (((char_length(source_url) <= 2000) AND (source_url ~* '^https://'::text)))
);

ALTER TABLE private.net_eu_tubifici1_manufacturing_proofs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.net_eu_tubifici1_manufacturing_proofs FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE private.net_eu_tubifici1_publication_ledger (
  "candidate_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "identity_evidence_id" uuid NOT NULL,
  "source_url" text NOT NULL,
  "published_at" timestamp with time zone DEFAULT now() NOT NULL,
  "release_contract" text DEFAULT 'net-eu-tubifici1-c1-factory-v1'::text NOT NULL,
  CONSTRAINT "net_eu_tubifici1_publication_ledger_candidate_id_fkey" FOREIGN KEY (candidate_id) REFERENCES public.network_company_discovery_candidates(id) ON DELETE RESTRICT,
  CONSTRAINT "net_eu_tubifici1_publication_ledger_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.network_companies(id) ON DELETE RESTRICT,
  CONSTRAINT "net_eu_tubifici1_publication_ledger_company_id_key" UNIQUE (company_id),
  CONSTRAINT "net_eu_tubifici1_publication_ledger_identity_evidence_id_fkey" FOREIGN KEY (identity_evidence_id) REFERENCES private.net_eu_tubifici1_identity_evidence(id) ON DELETE RESTRICT,
  CONSTRAINT "net_eu_tubifici1_publication_ledger_pkey" PRIMARY KEY (candidate_id)
);

ALTER TABLE private.net_eu_tubifici1_publication_ledger ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.net_eu_tubifici1_publication_ledger FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE private.net_eu_tubifici1_d5_operator_sources (
  "candidate_id" uuid NOT NULL,
  "operator_legal_name" text NOT NULL,
  "operator_trading_name" text,
  "operator_registration_id" text,
  "operator_vat_id" text,
  "legal_source_url" text NOT NULL,
  "factory_source_url" text NOT NULL,
  "factory_city" text,
  "process_code" text NOT NULL,
  "source_kind" text NOT NULL,
  "factual_note" text NOT NULL,
  "rights_state" text DEFAULT 'not_restricted'::text NOT NULL,
  "source_checked_at" timestamp with time zone DEFAULT now() NOT NULL,
  "company_id" uuid,
  "published_at" timestamp with time zone,
  CONSTRAINT "net_eu_tubifici1_d5_operator_sources_candidate_id_fkey" FOREIGN KEY (candidate_id) REFERENCES public.network_company_discovery_candidates(id) ON DELETE RESTRICT,
  CONSTRAINT "net_eu_tubifici1_d5_operator_sources_check" CHECK ((((company_id IS NULL) AND (published_at IS NULL)) OR ((company_id IS NOT NULL) AND (published_at IS NOT NULL)))),
  CONSTRAINT "net_eu_tubifici1_d5_operator_sources_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.network_companies(id) ON DELETE RESTRICT,
  CONSTRAINT "net_eu_tubifici1_d5_operator_sources_company_id_key" UNIQUE (company_id),
  CONSTRAINT "net_eu_tubifici1_d5_operator_sources_factory_source_url_check" CHECK (((factory_source_url ~* '^https://'::text) AND (char_length(factory_source_url) <= 2000))),
  CONSTRAINT "net_eu_tubifici1_d5_operator_sources_factual_note_check" CHECK (((char_length(factual_note) >= 24) AND (char_length(factual_note) <= 600))),
  CONSTRAINT "net_eu_tubifici1_d5_operator_sources_legal_source_url_check" CHECK (((legal_source_url ~* '^https://'::text) AND (char_length(legal_source_url) <= 2000))),
  CONSTRAINT "net_eu_tubifici1_d5_operator_sources_operator_legal_name_check" CHECK (((char_length(operator_legal_name) >= 6) AND (char_length(operator_legal_name) <= 255))),
  CONSTRAINT "net_eu_tubifici1_d5_operator_sources_pkey" PRIMARY KEY (candidate_id),
  CONSTRAINT "net_eu_tubifici1_d5_operator_sources_process_code_check" CHECK (((char_length(process_code) >= 5) AND (char_length(process_code) <= 80))),
  CONSTRAINT "net_eu_tubifici1_d5_operator_sources_rights_state_check" CHECK ((rights_state = 'not_restricted'::text)),
  CONSTRAINT "net_eu_tubifici1_d5_operator_sources_source_kind_check" CHECK ((source_kind = ANY (ARRAY['first_party'::text, 'official_registry'::text, 'official_operator'::text, 'first_party_subdomain'::text])))
);

ALTER TABLE private.net_eu_tubifici1_d5_operator_sources ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.net_eu_tubifici1_d5_operator_sources FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX net_eu_tubifici1_d5_source_ready ON private.net_eu_tubifici1_d5_operator_sources USING btree (source_checked_at) WHERE (company_id IS NULL);

REVOKE ALL ON SEQUENCE private.network_producer_structured_fact_events_id_seq FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.netpro1b_europe_country(p_country text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select upper(coalesce(p_country,'')) = any(array[
    'AT','BE','BG','CY','HR','DK','EE','FI','FR','DE','GR','IE','IT','LV',
    'LT','LU','MT','NL','PL','PT','CZ','RO','SK','SI','ES','SE','HU',
    'CH','GB','RS','TR','UA'
  ]);
$function$;

REVOKE ALL ON FUNCTION private.netpro1b_europe_country(text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.netpro1b_europe_country(text) TO authenticated;

CREATE FUNCTION private.netpro1b_module_role(p_module text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case p_module
    when 'producers' then 'producer'
    when 'distributors' then 'trader_distributor'
    when 'end_users' then 'end_user'
    when 'processors' then 'processor_service_provider'
    else null end;
$function$;

REVOKE ALL ON FUNCTION private.netpro1b_module_role(text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.netpro1b_module_role(text) TO authenticated;

CREATE FUNCTION private.netpro1b_allowed_for(p_organization_id uuid, p_module text, p_country text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := (select auth.uid());
  v_country text := upper(coalesce(p_country,''));
  v_event public.organization_product_entitlement_events%rowtype;
  v_territory text;
begin
  if v_user is null or private.netpro1b_module_role(p_module) is null
     or not private.netpro1b_europe_country(v_country) then
    return false;
  end if;

  if private.is_platform_superadmin() then
    return true;
  end if;

  if not exists(
    select 1 from public.organization_memberships m
    join public.organizations o on o.id=m.organization_id
    where m.user_id=v_user and m.organization_id=p_organization_id
      and m.status='active' and o.onboarding_status is distinct from 'suspended'
  ) then
    return false;
  end if;

  -- Existing full-network PRO users continue with their already-governed access.
  if private.pa1_3_network_access_allowed_for(p_organization_id) then
    return true;
  end if;

  -- Territory EU includes Italy. IT never unlocks RO or any other country.
  for v_territory in
    select unnest(case when v_country='IT'
      then array['eu','it']::text[] else array['eu']::text[] end)
  loop
    select * into v_event
    from public.organization_product_entitlement_events e
    where e.organization_id=p_organization_id
      and e.product_key='network_pro_'||p_module||'_'||v_territory
      and e.effective_at<=now()
    order by e.effective_at desc,e.event_order desc
    limit 1;

    if found and v_event.event_type='granted'
       and (v_event.expires_at is null or v_event.expires_at>now()) then
      return true;
    end if;
  end loop;
  return false;
end;
$function$;

REVOKE ALL ON FUNCTION private.netpro1b_allowed_for(uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.netpro1b_allowed_for(uuid,text,text) TO authenticated;

CREATE FUNCTION private.netpro1b_access_state_impl(p_organization_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_modules jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if not private.is_platform_superadmin() and not exists(
    select 1 from public.organization_memberships m
    join public.organizations o on o.id=m.organization_id
    where m.user_id=(select auth.uid()) and m.organization_id=p_organization_id
      and m.status='active' and o.onboarding_status is distinct from 'suspended'
  ) then
    raise exception 'No active membership for this company' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'module',m.module,'italy',private.netpro1b_allowed_for(p_organization_id,m.module,'IT'),
    'europe',private.netpro1b_allowed_for(p_organization_id,m.module,'RO')
  ) order by m.module),'[]'::jsonb)
  into v_modules
  from (values ('producers'),('distributors'),('end_users'),('processors')) m(module);
  return jsonb_build_object('contract','netpro1b-access-v1',
    'organization_id',p_organization_id,
    'legacy_full_network',private.pa1_3_network_access_allowed_for(p_organization_id),
    'modules',v_modules);
end;
$function$;

REVOKE ALL ON FUNCTION private.netpro1b_access_state_impl(uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.netpro1b_access_state_impl(uuid) TO authenticated;

CREATE FUNCTION private.netpro1b_scoped_directory_impl(p_organization_id uuid, p_module text, p_country text, p_query text, p_page integer, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_country text := upper(coalesce(p_country,''));
  v_role text := private.netpro1b_module_role(p_module);
  v_query text := btrim(coalesce(p_query,''));
  v_page integer := greatest(1,least(coalesce(p_page,1),10000));
  v_limit integer := greatest(1,least(coalesce(p_limit,18),24));
  v_rows jsonb;
  v_total integer;
begin
  if v_role is null or not private.netpro1b_europe_country(v_country)
     or char_length(v_query)>120 then
    raise exception 'Invalid Network PRO search parameters' using errcode='22023';
  end if;
  if not private.netpro1b_allowed_for(p_organization_id,p_module,v_country) then
    raise exception 'Network PRO module/country entitlement required'
      using errcode='42501';
  end if;

  with results as (
    select c.id,c.legal_name,c.trading_name,c.country_code,c.website_url
    from public.network_companies c
    where c.publication_status='published' and c.archived_at is null
      and c.country_code=v_country
      and exists(
        select 1 from public.network_company_role_assignments a
        join public.network_company_roles r on r.id=a.role_id
        where a.company_id=c.id and r.status='active' and r.canonical_key=v_role
      )
      and (v_query='' or position(lower(v_query) in
        lower(c.legal_name||' '||coalesce(c.trading_name,'')||' '||
          coalesce(c.website_domain,'')))>0)
  ), summary as (
    select count(*)::integer as total from results
  ), page_rows as (
    select * from results order by legal_name,id
    limit v_limit offset ((v_page-1)*v_limit)
  )
  select s.total,coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'name',coalesce(p.trading_name,p.legal_name),
    'country_code',p.country_code,'website_url',p.website_url
  ) order by p.legal_name,p.id) filter (where p.id is not null),'[]'::jsonb)
  into v_total,v_rows
  from summary s left join page_rows p on true
  group by s.total;

  return jsonb_build_object('contract','netpro1b-scoped-directory-v1',
    'module',p_module,'country',v_country,'total',coalesce(v_total,0),
    'page',v_page,'limit',v_limit,'items',coalesce(v_rows,'[]'::jsonb));
end;
$function$;

REVOKE ALL ON FUNCTION private.netpro1b_scoped_directory_impl(uuid,text,text,text,integer,integer) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.netpro1b_scoped_directory_impl(uuid,text,text,text,integer,integer) TO authenticated;

CREATE FUNCTION private.netproducers2_norm_standard(p_value text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  v text := upper(regexp_replace(btrim(coalesce(p_value,'')),'\s+',' ','g'));
begin
  -- «UNI EN 10219-1:2006» and «EN 10219» both belong to EN 10219.
  v := regexp_replace(v,'^UNI EN ?','EN ');
  if v ~ '^(EN|UNI|ISO|ASTM|API|DIN|ASME) ?[A-Z]? ?[0-9]' then
    v := regexp_replace(v,'^(EN|UNI|ISO|ASTM|API|DIN|ASME) ?([A-Z]?) ?([0-9]+[A-Z]*).*$','\1 \2\3');
  end if;
  return nullif(v,'');
end;
$function$;

REVOKE ALL ON FUNCTION private.netproducers2_norm_standard(text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.netproducers2_norm_value(p_kind text, p_value text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  with v as (
    select nullif(lower(regexp_replace(btrim(coalesce(p_value,'')),'\s+',' ','g')),'') as t
  )
  select case p_kind
    when 'technical_standard' then private.netproducers2_norm_standard(p_value)
    when 'steel_grade' then nullif(upper(regexp_replace(coalesce(p_value,''),'\s+','','g')),'')
    else (select case
      when t in ('chs','tondo','tondi','tubo tondo','tubi tondi','round','circolare','circolari') then 'tondo'
      when t in ('shs','quadro','quadri','quadrato','quadrati','tubo quadro','tubi quadri','square') then 'quadro'
      when t in ('rhs','rettangolare','rettangolari','tubo rettangolare','tubi rettangolari','rectangular') then 'rettangolare'
      else t end from v)
  end;
$function$;

REVOKE ALL ON FUNCTION private.netproducers2_norm_value(text,text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.netproducers2_evidence_impl(p_country text)
 RETURNS TABLE(company_id uuid, claim_kind text, norm text, label text, level text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with base as (
    select c.id,c.website_url,c.website_domain
    from public.network_companies c
    where c.publication_status='published' and c.archived_at is null
      and c.country_code=p_country and p_country='IT'
      and exists (
        select 1 from public.network_company_role_assignments a
        join public.network_company_roles r on r.id=a.role_id
        where a.company_id=c.id and r.canonical_key='producer' and r.status='active'
      )
  ), documented as (
    select e.company_id,e.claim_kind,
      private.netproducers2_norm_value(e.claim_kind,e.claim_value) as norm,
      e.claim_value as label,'documented'::text as level
    from private.network_producer_technical_claims e
    join base b on b.id=e.company_id
    where e.evidence_status='first_party_observed' and e.rights_status='link_only'
      -- Producer moderation wins: removed or source-withdrawn values never count.
      and not exists (
        select 1 from private.network_producer_structured_facts s
        where s.source_claim_id=e.id
          and (s.producer_review='removed' or s.visibility='withdrawn')
      )
  ), pdf_rows as (
    -- One documented value per (company, standard) and per (company, section) seen in PDF tables.
    select distinct r.company_id,'technical_standard'::text as claim_kind,
      private.netproducers2_norm_value('technical_standard',r.standard) as norm,
      r.standard as label,'documented'::text as level
    from private.network_producer_pdf_size_rows r
    join base b on b.id=r.company_id
    where r.owner_review<>'removed' and r.standard<>'CATALOGUE_UNSPECIFIED'
    union
    select distinct r.company_id,'section_shape'::text,
      private.netproducers2_norm_value('section_shape',
        case r.shape when 'CHS' then 'Tondo' when 'SHS' then 'Quadro' when 'RHS' then 'Rettangolare' end),
      case r.shape when 'CHS' then 'Tondo' when 'SHS' then 'Quadro' when 'RHS' then 'Rettangolare' end,
      'documented'::text
    from private.network_producer_pdf_size_rows r
    join base b on b.id=r.company_id
    where r.owner_review<>'removed'
  ), mentioned as (
    select a.company_id,a.claim_kind,
      private.netproducers2_norm_value(a.claim_kind,a.claim_value) as norm,
      a.claim_value as label,'mention'::text as level
    from private.network_producer_auto1_candidates a
    join base b on b.id=a.company_id
    join private.network_producer_auto1_sources q on q.company_id=a.company_id
    left join private.network_producer_auto1_product_pages pg
      on pg.company_id=a.company_id and pg.source_url=a.source_url
    where a.evidence_status='confirmed'
      and a.evidence_level='source_mention_only'
      and q.source_url=b.website_url and q.canonical_domain=b.website_domain
      and q.last_checked_at>=now()-interval '35 days'
      and (
        (a.verifier_version='netproducers-auto1b-v1'
         and a.source_url=q.source_url and a.source_sha256=q.last_sha256)
        or
        (a.verifier_version='netproducers-auto1a3-v1'
         and pg.id is not null and a.source_url=pg.source_url
         and a.source_sha256=pg.last_sha256
         and pg.status in ('candidate_review','processed','unchanged')
         and pg.last_checked_at>=now()-interval '35 days'
         and pg.root_sha256=q.last_sha256 and pg.root_source_url=q.source_url
         and pg.canonical_domain=q.canonical_domain)
      )
  )
  select company_id,claim_kind,norm,label,level from documented where norm is not null
  union all
  select company_id,claim_kind,norm,label,level from pdf_rows where norm is not null
  union all
  select company_id,claim_kind,norm,label,level from mentioned where norm is not null;
$function$;

REVOKE ALL ON FUNCTION private.netproducers2_evidence_impl(text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.netproducers2_directory_impl(p_organization_id uuid, p_country text, p_query text, p_products text[], p_standards text[], p_grades text[], p_region text, p_documented_only boolean, p_include_mentions boolean, p_sort text, p_page integer, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_country text := upper(coalesce(p_country,''));
  v_query text := btrim(coalesce(p_query,''));
  v_region text := nullif(btrim(coalesce(p_region,'')),'');
  v_sort text := coalesce(nullif(p_sort,''),'name');
  v_docs_only boolean := coalesce(p_documented_only,false);
  v_mentions boolean := coalesce(p_include_mentions,false);
  v_page integer := greatest(1,least(coalesce(p_page,1),10000));
  v_limit integer := greatest(1,least(coalesce(p_limit,18),24));
  v_products text[];
  v_standards text[];
  v_grades text[];
  v_rows jsonb;
  v_total integer;
begin
  if v_country<>'IT' or char_length(v_query)>120 or char_length(coalesce(v_region,''))>90
     or v_sort not in ('name','documented')
     or coalesce(cardinality(p_products),0)>10 or coalesce(cardinality(p_standards),0)>10
     or coalesce(cardinality(p_grades),0)>10
     or exists(select 1 from unnest(coalesce(p_products,'{}')||coalesce(p_standards,'{}')||coalesce(p_grades,'{}')) x
               where x is null or char_length(x) not between 1 and 80) then
    raise exception 'Invalid producer filter parameters' using errcode='22023';
  end if;
  if not private.netpro1b_allowed_for(p_organization_id,'producers',v_country) then
    raise exception 'Network PRO producer/country entitlement required' using errcode='42501';
  end if;

  select coalesce(array_agg(distinct private.netproducers2_norm_value('manufacturing_process',x)),'{}')
    into v_products from unnest(coalesce(p_products,'{}')) x;
  select coalesce(array_agg(distinct private.netproducers2_norm_value('technical_standard',x)),'{}')
    into v_standards from unnest(coalesce(p_standards,'{}')) x;
  select coalesce(array_agg(distinct private.netproducers2_norm_value('steel_grade',x)),'{}')
    into v_grades from unnest(coalesce(p_grades,'{}')) x;

  with base as (
    select c.id,c.legal_name,c.trading_name,c.country_code,c.website_url
    from public.network_companies c
    where c.publication_status='published' and c.archived_at is null
      and c.country_code=v_country
      and exists (
        select 1 from public.network_company_role_assignments a
        join public.network_company_roles r on r.id=a.role_id
        where a.company_id=c.id and r.canonical_key='producer' and r.status='active'
      )
      and (v_query='' or position(lower(v_query) in
        lower(c.legal_name||' '||coalesce(c.trading_name,'')||' '||coalesce(c.website_domain,'')))>0)
      and (v_region is null or exists (
        select 1 from public.network_facilities f
        where f.company_id=c.id and f.publication_status='published'
          and f.archived_at is null and f.country_code='IT'
          and lower(btrim(f.region))=lower(v_region)
      ))
  ), ev as (
    select e.* from private.netproducers2_evidence_impl(v_country) e
    join base b on b.id=e.company_id
  ), matchable as (
    -- Filters match documented values; mentions only when the user switches them on.
    select * from ev where level='documented' or v_mentions
  ), filtered as (
    select b.* from base b
    where (cardinality(v_products)=0 or exists (select 1 from matchable m
             where m.company_id=b.id and m.claim_kind in ('manufacturing_process','section_shape')
               and m.norm=any(v_products)))
      and (cardinality(v_standards)=0 or exists (select 1 from matchable m
             where m.company_id=b.id and m.claim_kind='technical_standard' and m.norm=any(v_standards)))
      and (cardinality(v_grades)=0 or exists (select 1 from matchable m
             where m.company_id=b.id and m.claim_kind='steel_grade' and m.norm=any(v_grades)))
      and (not v_docs_only or exists (select 1 from ev d
             where d.company_id=b.id and d.level='documented'))
  ), scored as (
    select f.*,
      (select count(distinct d.claim_kind||':'||d.norm) from ev d
        where d.company_id=f.id and d.level='documented')::integer as documented_values,
      (select count(*) from private.network_producer_catalog_links l
        where l.company_id=f.id and l.source_status='official_link_observed')::integer as catalogs,
      (select count(distinct d.claim_kind||':'||d.norm) from ev d
        where d.company_id=f.id and d.level='mention')::integer as mentions
    from filtered f
  ), ordered as (
    select sc.*,row_number() over (order by
      case when v_sort='documented' then sc.documented_values else 0 end desc,
      case when v_sort='documented' then sc.catalogs else 0 end desc,
      case when v_sort='documented' then sc.mentions else 0 end desc,
      sc.legal_name,sc.id) as rn
    from scored sc
  ), summary as (
    select count(*)::integer as total from ordered
  ), numbered as (
    select * from ordered
    where rn>(v_page-1)*v_limit and rn<=v_page*v_limit
  )
  select s.total,coalesce(jsonb_agg(jsonb_build_object(
    'id',n.id,'name',coalesce(n.trading_name,n.legal_name),
    'country_code',n.country_code,'website_url',n.website_url,
    'documented_values',n.documented_values,'catalogs',n.catalogs,'mentions',n.mentions
  ) order by n.rn) filter (where n.id is not null),'[]'::jsonb)
  into v_total,v_rows
  from summary s left join numbered n on true
  group by s.total;

  return jsonb_build_object('contract','netproducers2-directory-v1',
    'country',v_country,'total',coalesce(v_total,0),'page',v_page,'limit',v_limit,
    'sort',v_sort,'documented_only',v_docs_only,'include_mentions',v_mentions,
    'items',coalesce(v_rows,'[]'::jsonb),
    'manufacturer_confirmed',false,'exact_combination_confirmed',false);
end;
$function$;

REVOKE ALL ON FUNCTION private.netproducers2_directory_impl(uuid,text,text,text[],text[],text[],text,boolean,boolean,text,integer,integer) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.netproducers2_directory_impl(uuid,text,text,text[],text[],text[],text,boolean,boolean,text,integer,integer) TO authenticated;

CREATE FUNCTION private.netproducers1_technical_claims_impl(p_organization_id uuid, p_company_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_items jsonb;
begin
 if not private.netpro1b_allowed_for(p_organization_id,'producers','IT') then
   raise exception 'Network PRO producer/country entitlement required'
     using errcode='42501';
 end if;
 if p_company_ids is null or cardinality(p_company_ids) not between 1 and 24 then
   raise exception 'Bounded company IDs required' using errcode='22023';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',v.id,'company_id',v.company_id,'product_scope',v.product_scope,
   'claim_kind',v.claim_kind,'claim_value',v.claim_value,
   'source_url',v.source_url,'source_title',v.source_title,
   'evidence_status',v.evidence_status,'rights_status',v.rights_status,
   'observed_at',v.observed_at
 ) order by v.company_id,v.claim_kind,v.claim_value),'[]'::jsonb)
 into v_items
 from (
   select e.*
   from private.network_producer_technical_claims e
   join public.network_companies c on c.id=e.company_id
   where e.company_id=any(p_company_ids)
     and e.evidence_status='first_party_observed'
     and c.publication_status='published' and c.archived_at is null
     and c.country_code='IT'
     and exists (
       select 1 from public.network_company_role_assignments a
       join public.network_company_roles r on r.id=a.role_id
       where a.company_id=c.id and r.canonical_key='producer'
         and r.status='active'
     )
     -- NET-PRODUCERS-FILTERS2: a value removed by the producer (or whose source was withdrawn) is hidden.
     and not exists (
       select 1 from private.network_producer_structured_facts s
       where s.source_claim_id=e.id
         and (s.producer_review='removed' or s.visibility='withdrawn')
     )
   order by e.company_id,e.claim_kind,e.claim_value
   limit 160
 ) v;
 return jsonb_build_object('contract','netproducers1-technical-claims-v1',
   'items',v_items,'total',jsonb_array_length(v_items));
end;
$function$;

REVOKE ALL ON FUNCTION private.netproducers1_technical_claims_impl(uuid,uuid[]) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.netproducers1_technical_claims_impl(uuid,uuid[]) TO authenticated;

CREATE FUNCTION private.net_eu_tubifici1_c2_factory_claims_impl(p_organization_id uuid, p_country text, p_company_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_country text := upper(btrim(coalesce(p_country,'')));
 v_items jsonb;
begin
 if v_country='IT' or v_country='US'
   or not private.netpro1b_europe_country(v_country)
   or p_company_ids is null or cardinality(p_company_ids) not between 1 and 24
   or array_position(p_company_ids,null::uuid) is not null
 then
   raise exception 'Invalid bounded EU factory process request' using errcode='22023';
 end if;
 -- Same tenant/module/territory entitlement as the canonical PRO directory.
 -- An Italy-only producer plan cannot read DE, PL or other EU countries.
 if not private.netpro1b_allowed_for(p_organization_id,'producers',v_country)
 then
   raise exception 'Network PRO producers/Europe entitlement required'
    using errcode='42501';
 end if;

 select coalesce(jsonb_agg(jsonb_build_object(
   'id',e.id,'company_id',e.entity_id,'product_scope','tubes_pipes',
   'claim_kind','manufacturing_process','claim_value',e.process_label,
   'source_url',e.source_url,
   'source_title','Processo produttivo osservato sulla fonte ufficiale',
   'observed_at',e.captured_at,
   'evidence_status','first_party_observed','rights_status','link_only'
 ) order by e.entity_id,e.process_label),'[]'::jsonb)
 into v_items
 from (
   select distinct a.id,a.entity_id,a.captured_at,
     a.source_reference source_url,
     case m.process_code
       when 'seamless_hot_rolled' then 'Tubi senza saldatura · laminazione a caldo'
       when 'seamless_hot_rolled_cold_drawn' then 'Tubi senza saldatura · laminazione e trafilatura'
       when 'welded_longitudinal_uoe' then 'Tubi saldati longitudinalmente · UOE'
       when 'welded_stainless_hollow_sections' then 'Tubi e profili inox saldati'
       when 'cold_formed_tubes_profiles' then 'Tubi e profili formati a freddo'
       when 'welded_steel_tubes' then 'Tubi in acciaio saldati'
       else null
     end as process_label
   from public.network_companies c
   join private.net_eu_tubifici1_publication_ledger l
     on l.company_id=c.id
   join private.net_eu_tubifici1_manufacturing_proofs m
     on m.candidate_id=l.candidate_id
       and m.published_company_id=c.id
       and m.published_at is not null
       and m.proof_status='qualified_firstparty'
       and m.source_kind='first_party_html'
       and m.factory_country_code=c.country_code
       and l.source_url=m.source_url
   join public.network_data_assertions a
     on a.entity_type='company' and a.entity_id=c.id
       and a.field_path='eu_tube_factory_firstparty_observation'
       and a.source_type='public_web'
       and a.ownership_type='platform_curated'
       and a.review_state='accepted'
       and a.source_reference=m.source_url
       and a.asserted_value->>'source_level'='first_party_observed'
       and a.asserted_value->>'manufacturer_confirmed'='false'
       and a.asserted_value->>'specific_dimensions_verified'='false'
       and a.asserted_value->>'process'=m.process_code
   where c.id=any(p_company_ids) and c.country_code=v_country
     and c.publication_status='published' and c.archived_at is null
     -- Company claiming or later legal verification must not erase an
     -- independently observed, source-linked physical manufacturing fact.
     and char_length(m.source_url)<=1200
     and m.source_url ~* '^https://'
     and lower(regexp_replace(split_part(split_part(m.source_url,'/',3),':',1),'^www[.]',''))
       =lower(c.website_domain)
     and exists(
       select 1 from public.network_company_role_assignments ra
       join public.network_company_roles ro on ro.id=ra.role_id
       where ra.company_id=c.id and ro.canonical_key='producer' and ro.status='active'
     )
     and exists(
       select 1 from public.network_company_products cp
       join public.network_product_families pf on pf.id=cp.product_family_id
       where cp.company_id=c.id and cp.relationship_type='produces'
         and pf.canonical_key='tubes_pipes' and pf.status='active'
     )
   limit 24
 ) e
 where e.process_label is not null;
 return jsonb_build_object('contract','netproducers1-technical-claims-v1',
    'items',v_items,'total',jsonb_array_length(v_items));
end;
$function$;

REVOKE ALL ON FUNCTION private.net_eu_tubifici1_c2_factory_claims_impl(uuid,text,uuid[]) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.net_eu_tubifici1_c2_factory_claims_impl(uuid,text,uuid[]) TO authenticated;

CREATE FUNCTION private.net_eu_tubifici1_d5d_technical_claims_impl(p_organization_id uuid, p_country text, p_company_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_country text := upper(btrim(coalesce(p_country,'')));
  v_base jsonb;
  v_extra jsonb;
  v_merged jsonb;
  v_room integer;
begin
  -- A real user session and *country/module/organization* entitlement are
  -- enforced by the existing C2 function, even when the new function is
  -- invoked directly. No service-role or public bypass.
  if v_country in ('IT','US') or not private.netpro1b_europe_country(v_country)
     or p_company_ids is null or cardinality(p_company_ids) not between 1 and 24
     or array_position(p_company_ids,null::uuid) is not null
  then
    raise exception 'Invalid bounded Europe producers technical request'
      using errcode='22023';
  end if;
  v_base := private.net_eu_tubifici1_c2_factory_claims_impl(
    p_organization_id, v_country, p_company_ids
  );
  if v_base->>'contract'<>'netproducers1-technical-claims-v1'
     or jsonb_typeof(v_base->'items')<>'array' then
    raise exception 'Unexpected C2 source evidence contract' using errcode='22023';
  end if;

  v_room := greatest(0,160-jsonb_array_length(v_base->'items'));
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,'company_id',t.company_id,'product_scope',t.product_scope,
    'claim_kind',t.claim_kind,'claim_value',t.claim_value,
    'source_url',t.source_url,'source_title',t.source_title,
    'observed_at',t.observed_at,'evidence_status',t.evidence_status,
    'rights_status',t.rights_status
  ) order by t.company_id,t.claim_kind,t.claim_value,t.id),'[]'::jsonb)
  into v_extra
  from (
    select tc.*
    from private.network_producer_technical_claims tc
    join public.network_companies c on c.id=tc.company_id
    where c.id=any(p_company_ids) and c.country_code=v_country
      and c.publication_status='published' and c.archived_at is null
      and tc.evidence_status='first_party_observed'
      and tc.rights_status='link_only'
      and tc.source_url ~ '^https://[^[:space:]<>]+$'
      and char_length(tc.source_url)<=1200
      -- No other company's document or ungrounded third-party link.
      and lower(regexp_replace(split_part(tc.source_url,'/',3),'^www[.]',''))
          = lower(regexp_replace(coalesce(c.website_domain,''),'^www[.]',''))
      and exists (
        select 1 from public.network_company_role_assignments ra
        join public.network_company_roles ro on ro.id=ra.role_id
        where ra.company_id=c.id and ro.status='active'
          and ro.canonical_key='producer'
      )
      and exists (
        select 1 from public.network_company_products cp
        join public.network_product_families pf on pf.id=cp.product_family_id
        where cp.company_id=c.id and cp.relationship_type='produces'
          and pf.status='active' and pf.canonical_key='tubes_pipes'
      )
      and exists (
        select 1
        from private.net_eu_tubifici1_d5_operator_sources s
        join public.network_data_assertions a
          on a.entity_type='company' and a.entity_id=c.id
          and a.review_state='accepted'
          and a.field_path='eu_tube_factory_reconciled_operator'
          and a.source_reference=s.factory_source_url
        where s.company_id=c.id and s.published_at is not null
          and s.rights_state='not_restricted'
      )
    order by tc.company_id,tc.claim_kind,tc.claim_value,tc.id
    limit v_room
  ) t;

  v_merged := (v_base->'items') || v_extra;
  return jsonb_build_object(
    'contract','netproducers1-technical-claims-v1',
    'items',v_merged,'total',jsonb_array_length(v_merged)
  );
end;
$function$;

REVOKE ALL ON FUNCTION private.net_eu_tubifici1_d5d_technical_claims_impl(uuid,text,uuid[]) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.net_eu_tubifici1_d5d_technical_claims_impl(uuid,text,uuid[]) TO authenticated;

CREATE FUNCTION private.netproducers1_catalog_index_impl(p_organization_id uuid, p_company_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_docs jsonb;
begin
  if not private.netpro1b_allowed_for(p_organization_id,'producers','IT') then
    raise exception 'Network PRO producer/country entitlement required'
      using errcode='42501';
  end if;
  if p_company_ids is null or cardinality(p_company_ids) not between 1 and 24 then
    raise exception 'Bounded company ID list required' using errcode='22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',q.id,'company_id',q.company_id,'title',q.title,'source_url',q.source_url,
    'document_type',q.document_type,'language_codes',to_jsonb(q.language_codes),
    'edition_year',q.edition_year,'rights_status',q.rights_status,
    'source_status',q.source_status
  ) order by q.company_id,q.title),'[]'::jsonb)
  into v_docs from (
    select d.*
    from private.network_producer_catalog_links d
    join public.network_companies c on c.id=d.company_id
    where d.company_id=any(p_company_ids)
      and d.source_status='official_link_observed'
      and c.publication_status='published'
      and c.archived_at is null and c.country_code='IT'
      and exists (
       select 1 from public.network_company_role_assignments a
       join public.network_company_roles r on r.id=a.role_id
       where a.company_id=c.id and r.canonical_key='producer' and r.status='active'
      )
    order by d.company_id,d.title
    limit 60
  ) q;
  return jsonb_build_object('contract','netproducers1-catalog-index-v1',
    'items',v_docs,'total',jsonb_array_length(v_docs));
end;
$function$;

REVOKE ALL ON FUNCTION private.netproducers1_catalog_index_impl(uuid,uuid[]) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.netproducers1_catalog_index_impl(uuid,uuid[]) TO authenticated;

CREATE FUNCTION private.netproducers1_structure_dimension(p_value text)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  v_shape text;
  v_d text[];
  v_wh text[];
  v_t text[];
  v_result jsonb:='{}'::jsonb;
begin
  if p_value is null or length(p_value)>200 then return v_result; end if;
  if lower(p_value) like 'tondo%' then v_shape:='CHS';
  elsif lower(p_value) like 'quadro%' then v_shape:='SHS';
  elsif lower(p_value) like 'rettangolare%' then v_shape:='RHS';
  end if;
  if v_shape is not null then
    v_result:=jsonb_build_object('shape_code',v_shape);
  end if;
  if v_shape='CHS' then
    v_d:=regexp_match(p_value,
      'Ø[[:space:]]*([0-9]+[,.]?[0-9]*)[[:space:]]*[–-][[:space:]]*([0-9]+[,.]?[0-9]*)');
    if v_d is not null then
      v_result:=v_result||jsonb_build_object(
        'diameter_min_mm',replace(v_d[1],',','.')::numeric,
        'diameter_max_mm',replace(v_d[2],',','.')::numeric);
    end if;
  elsif v_shape in ('SHS','RHS') then
    v_wh:=regexp_match(p_value,
      '([0-9]+[,.]?[0-9]*)[×xX]([0-9]+[,.]?[0-9]*)[[:space:]]*[–-][[:space:]]*([0-9]+[,.]?[0-9]*)[×xX]([0-9]+[,.]?[0-9]*)');
    if v_wh is not null then
      v_result:=v_result||jsonb_build_object(
        'width_min_mm',replace(v_wh[1],',','.')::numeric,
        'height_min_mm',replace(v_wh[2],',','.')::numeric,
        'width_max_mm',replace(v_wh[3],',','.')::numeric,
        'height_max_mm',replace(v_wh[4],',','.')::numeric);
    end if;
  end if;
  v_t:=regexp_match(p_value,
    '(sp[.]|spessore[^:]{0,50}:)[[:space:]]*([0-9]+[,.]?[0-9]*)[[:space:]]*[–-][[:space:]]*([0-9]+[,.]?[0-9]*)',
    'i');
  if v_t is not null then
    v_result:=v_result||jsonb_build_object(
      'thickness_min_mm',replace(v_t[2],',','.')::numeric,
      'thickness_max_mm',replace(v_t[3],',','.')::numeric);
  end if;
  return v_result;
end;
$function$;

REVOKE ALL ON FUNCTION private.netproducers1_structure_dimension(text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.netproducers1_structured_sync_claim(p_claim uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v private.network_producer_technical_claims%rowtype;
  v_norm jsonb;
  v_id uuid;
  v_valid boolean;
begin
  select * into v from private.network_producer_technical_claims where id=p_claim;
  if not found then return; end if;
  select exists(
    select 1 from public.network_companies c
    join public.network_company_role_assignments a on a.company_id=c.id
    join public.network_company_roles r on r.id=a.role_id
    where c.id=v.company_id and c.country_code='IT'
      and c.publication_status='published' and c.archived_at is null
      and c.website_domain is not null
      and length(c.website_domain)>4
      and r.canonical_key='producer' and r.status='active'
      -- Accept canonical first-party hostname or first-party subdomain only.
      and (
        regexp_replace(lower(split_part(v.source_url,'/',3)),'^www[.]','') =
          regexp_replace(lower(c.website_domain),'^www[.]','')
        or right(regexp_replace(lower(split_part(v.source_url,'/',3)),'^www[.]',''),
                 length(regexp_replace(lower(c.website_domain),'^www[.]',''))+1)
           ='.'||regexp_replace(lower(c.website_domain),'^www[.]','')
      )
  ) into v_valid;
  if not v_valid or v.evidence_status<>'first_party_observed'
    or v.rights_status<>'link_only' then
    update private.network_producer_structured_facts
      set visibility='withdrawn',updated_at=now()
    where source_claim_id=p_claim and visibility='published'
    returning id into v_id;
    if v_id is not null then
      insert into private.network_producer_structured_fact_events(
        fact_id,company_id,action
      ) values(v_id,v.company_id,'source_withdrawn');
    end if;
    return;
  end if;

  v_norm:=case when v.claim_kind='dimension_range'
    then private.netproducers1_structure_dimension(v.claim_value)
    else '{}'::jsonb end;

  insert into private.network_producer_structured_facts(
    source_claim_id,company_id,product_scope,kind,value,source_url,
    source_title,shape_code,diameter_min_mm,diameter_max_mm,
    width_min_mm,width_max_mm,height_min_mm,height_max_mm,
    thickness_min_mm,thickness_max_mm
  ) values(
    v.id,v.company_id,v.product_scope,v.claim_kind,v.claim_value,v.source_url,
    v.source_title,v_norm->>'shape_code',
    (v_norm->>'diameter_min_mm')::numeric,(v_norm->>'diameter_max_mm')::numeric,
    (v_norm->>'width_min_mm')::numeric,(v_norm->>'width_max_mm')::numeric,
    (v_norm->>'height_min_mm')::numeric,(v_norm->>'height_max_mm')::numeric,
    (v_norm->>'thickness_min_mm')::numeric,(v_norm->>'thickness_max_mm')::numeric
  )
  on conflict(source_claim_id) do update set
    product_scope=excluded.product_scope,
    kind=excluded.kind,value=excluded.value,source_url=excluded.source_url,
    source_title=excluded.source_title,shape_code=excluded.shape_code,
    diameter_min_mm=excluded.diameter_min_mm,
    diameter_max_mm=excluded.diameter_max_mm,
    width_min_mm=excluded.width_min_mm,width_max_mm=excluded.width_max_mm,
    height_min_mm=excluded.height_min_mm,height_max_mm=excluded.height_max_mm,
    thickness_min_mm=excluded.thickness_min_mm,
    thickness_max_mm=excluded.thickness_max_mm,
    updated_at=now()
  -- Never silently restore a producer-removed or source-withdrawn assertion.
  where private.network_producer_structured_facts.producer_review<>'removed'
    and private.network_producer_structured_facts.visibility='published'
  returning id into v_id;

  if v_id is not null and not exists(
    select 1 from private.network_producer_structured_fact_events
    where fact_id=v_id
  ) then
    insert into private.network_producer_structured_fact_events(
      fact_id,company_id,action
    ) values(v_id,v.company_id,'auto_published');
  end if;
end;
$function$;

REVOKE ALL ON FUNCTION private.netproducers1_structured_sync_claim(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.netproducers1_structured_claim_trigger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.netproducers1_structured_sync_claim(new.id);
  return new;
end;
$function$;

REVOKE ALL ON FUNCTION private.netproducers1_structured_claim_trigger() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.netproducers1_structured_events_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  raise exception 'Producer fact review history is append only' using errcode='42501';
end;
$function$;

REVOKE ALL ON FUNCTION private.netproducers1_structured_events_immutable() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.netpro1b_access_state(p_organization_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select private.netpro1b_access_state_impl(p_organization_id);
$function$;

REVOKE ALL ON FUNCTION public.netpro1b_access_state(uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.netpro1b_access_state(uuid) TO authenticated;

CREATE FUNCTION public.netpro1b_scoped_directory(p_organization_id uuid, p_module text, p_country text, p_query text DEFAULT NULL::text, p_page integer DEFAULT 1, p_limit integer DEFAULT 18)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select private.netpro1b_scoped_directory_impl(
    p_organization_id,p_module,p_country,p_query,p_page,p_limit
  );
$function$;

REVOKE ALL ON FUNCTION public.netpro1b_scoped_directory(uuid,text,text,text,integer,integer) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.netpro1b_scoped_directory(uuid,text,text,text,integer,integer) TO authenticated;

CREATE FUNCTION public.netproducers2_directory(p_organization_id uuid, p_country text, p_query text DEFAULT NULL::text, p_products text[] DEFAULT NULL::text[], p_standards text[] DEFAULT NULL::text[], p_grades text[] DEFAULT NULL::text[], p_region text DEFAULT NULL::text, p_documented_only boolean DEFAULT false, p_include_mentions boolean DEFAULT false, p_sort text DEFAULT 'name'::text, p_page integer DEFAULT 1, p_limit integer DEFAULT 18)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select private.netproducers2_directory_impl(
    p_organization_id,p_country,p_query,p_products,p_standards,p_grades,p_region,
    p_documented_only,p_include_mentions,p_sort,p_page,p_limit
  );
$function$;

REVOKE ALL ON FUNCTION public.netproducers2_directory(uuid,text,text,text[],text[],text[],text,boolean,boolean,text,integer,integer) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.netproducers2_directory(uuid,text,text,text[],text[],text[],text,boolean,boolean,text,integer,integer) TO authenticated;

CREATE FUNCTION public.netproducers1_technical_claims(p_organization_id uuid, p_company_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select private.netproducers1_technical_claims_impl(p_organization_id,p_company_ids);
$function$;

REVOKE ALL ON FUNCTION public.netproducers1_technical_claims(uuid,uuid[]) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.netproducers1_technical_claims(uuid,uuid[]) TO authenticated;

CREATE FUNCTION public.net_eu_tubifici1_d5d_technical_claims(p_organization_id uuid, p_country text, p_company_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select private.net_eu_tubifici1_d5d_technical_claims_impl(
   p_organization_id,p_country,p_company_ids
 );
$function$;

REVOKE ALL ON FUNCTION public.net_eu_tubifici1_d5d_technical_claims(uuid,text,uuid[]) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.net_eu_tubifici1_d5d_technical_claims(uuid,text,uuid[]) TO authenticated;

CREATE FUNCTION public.netproducers1_catalog_index(p_organization_id uuid, p_company_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select private.netproducers1_catalog_index_impl(p_organization_id,p_company_ids);
$function$;

REVOKE ALL ON FUNCTION public.netproducers1_catalog_index(uuid,uuid[]) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.netproducers1_catalog_index(uuid,uuid[]) TO authenticated;

CREATE TRIGGER netproducers1_structured_auto_publish AFTER INSERT OR UPDATE OF evidence_status, claim_value, source_url, source_title, product_scope ON private.network_producer_technical_claims FOR EACH ROW EXECUTE FUNCTION private.netproducers1_structured_claim_trigger();

CREATE TRIGGER netproducers1_structured_events_append_only BEFORE DELETE OR UPDATE ON private.network_producer_structured_fact_events FOR EACH ROW EXECUTE FUNCTION private.netproducers1_structured_events_immutable();
