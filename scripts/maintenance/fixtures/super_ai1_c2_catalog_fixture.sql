-- Disposable fixture for C.2 SQL projection only. Never apply hosted.
-- Source-match and grant use the same fixed daily anchor, like the issuer's single v_now.
CREATE SCHEMA private;
CREATE TABLE public.network_companies(id uuid PRIMARY KEY, legal_name text, website_domain text, country_code text, publication_status text, archived_at timestamptz);
CREATE TABLE public.network_company_claims(network_company_id uuid, organization_id uuid, status text, proof_status text, proof_verified_at timestamptz, revoked_at timestamptz);
CREATE TABLE public.organization_memberships(organization_id uuid,user_id uuid,role text,status text);
CREATE TABLE public.network_company_roles(id uuid,canonical_key text,status text);
CREATE TABLE public.network_company_role_assignments(company_id uuid,role_id uuid);
CREATE TABLE private.network_producer_catalog_links(id uuid,company_id uuid);
CREATE TABLE private.network_producer_catalog_grants(catalog_id uuid PRIMARY KEY,company_id uuid,document_sha256 text,source_url text,edition text,document_format text,rights text[],verification_method text,verified_at timestamptz,expires_at timestamptz,status text,revoked_at timestamptz);
CREATE TABLE private.network_producer_catalog_submissions(catalog_id uuid PRIMARY KEY,company_id uuid,document_sha256 text,source_url text,edition text,document_format text,state text,uploaded_at timestamptz,source_checked_at timestamptz,source_match_sha256 text,withdrawn_at timestamptz,organization_id uuid,submitted_by uuid);
CREATE TABLE private.network_producer_catalog_pdf_candidates(id uuid PRIMARY KEY,catalog_id uuid,company_id uuid,document_sha256 text,source_locator text,source_page int,source_line int,source_line_sha256 text,standard text,grade text,shape text,dimensions_mm jsonb,evidence_status text,extraction_method text,observed_at timestamptz);
CREATE TABLE private.network_producer_catalog_candidate_rows(id uuid PRIMARY KEY,catalog_id uuid,company_id uuid,document_sha256 text,source_locator text,standard text,grade text,shape text,dimensions_mm jsonb,evidence_status text,observed_at timestamptz);
CREATE TABLE private.network_producer_catalog_verifications(candidate_row_id uuid PRIMARY KEY,catalog_id uuid,company_id uuid,document_sha256 text,source_locator text,verification_method text,evidence_status text,verified_at timestamptz,stale_at timestamptz);
INSERT INTO public.network_companies VALUES ('00000000-0000-4000-8000-000000000004','Synthetic producer','mill.example.test','IT','published',NULL);
INSERT INTO public.network_company_claims VALUES ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','approved','verified',now()-interval '10 days',NULL);
INSERT INTO public.organization_memberships VALUES ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','admin','active');
INSERT INTO public.network_company_roles VALUES ('00000000-0000-4000-8000-000000000009','producer','active');
INSERT INTO public.network_company_role_assignments VALUES ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000009');
INSERT INTO private.network_producer_catalog_links VALUES ('00000000-0000-4000-8000-000000000008','00000000-0000-4000-8000-000000000004');
INSERT INTO private.network_producer_catalog_grants VALUES
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004',repeat('a',64),'https://mill.example.test/catalog.pdf','2026','pdf',ARRAY['extract','store_derived','use_in_producer_search'],'verified_company_authorization',date_trunc('day',now())-interval '2 days',now()+interval '30 days','approved',NULL),
 ('00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000004',repeat('c',64),'https://mill.example.test/catalog.csv','2026','csv',ARRAY['extract','store_derived','use_in_producer_search'],'verified_company_authorization',date_trunc('day',now())-interval '2 days',now()+interval '30 days','approved',NULL);
INSERT INTO private.network_producer_catalog_submissions VALUES
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004',repeat('a',64),'https://mill.example.test/catalog.pdf','2026','pdf','in_analysis',now()-interval '3 days',date_trunc('day',now())-interval '2 days',repeat('a',64),NULL,'00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'),
 ('00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000004',repeat('c',64),'https://mill.example.test/catalog.csv','2026','csv','in_analysis',now()-interval '3 days',date_trunc('day',now())-interval '2 days',repeat('c',64),NULL,'00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002');
INSERT INTO private.network_producer_catalog_pdf_candidates VALUES
 ('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004',repeat('a',64),'pdf_page:4:line:2',4,2,repeat('b',64),'EN10219','S355J2H','RHS','[200,100,6]','pending_verification','pypdf_layout_exact_line_v1',now()-interval '1 day');
INSERT INTO private.network_producer_catalog_candidate_rows VALUES
 ('00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000004',repeat('c',64),'csv_row:2','EN10219','S355J2H','RHS','[200,100,6]','pending_verification',now()-interval '1 day');
INSERT INTO private.network_producer_catalog_verifications VALUES
 ('00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000004',repeat('c',64),'csv_row:2','licensed_csv_exact_row_v1','source_verified',now()-interval '12 hours',NULL);
