-- C.2 internal maintenance query. Read-only, one exact catalog/company.
-- Parameters are bound by an authorized maintenance caller, never by a customer
-- or LLM. Not a public RPC, migration, entitlement reader, or permission grant.
-- Requires the existing canonical private tables; do not broaden their ACLs.
-- psql --set=catalog_id=<uuid> --set=company_id=<uuid> with a read-only session.
WITH eligible AS (
  SELECT g.*, s.state AS submission_state, s.uploaded_at, s.withdrawn_at,
         s.source_checked_at, s.source_match_sha256,
         c.legal_name, c.website_domain, c.country_code, c.publication_status,c.archived_at
  FROM private.network_producer_catalog_grants g
  JOIN private.network_producer_catalog_submissions s ON s.catalog_id=g.catalog_id
    AND s.company_id=g.company_id AND s.document_sha256=g.document_sha256
    AND s.source_url=g.source_url AND s.edition=g.edition AND s.document_format=g.document_format
  JOIN public.network_companies c ON c.id=g.company_id
  WHERE g.catalog_id=:'catalog_id'::uuid AND g.company_id=:'company_id'::uuid
    AND g.status='approved' AND g.revoked_at IS NULL
    AND g.verified_at<=now() AND g.expires_at>now() AND g.verification_method='verified_company_authorization'
    AND g.rights @> ARRAY['extract','store_derived','use_in_producer_search']::text[] AND cardinality(g.rights)=3
    AND s.state='in_analysis' AND s.withdrawn_at IS NULL AND s.uploaded_at IS NOT NULL
    AND s.source_match_sha256=g.document_sha256 AND s.source_checked_at BETWEEN s.uploaded_at AND g.verified_at
    AND c.country_code='IT' AND c.publication_status='published' AND c.archived_at IS NULL
    AND regexp_replace(lower(split_part(g.source_url,'/',3)),'^www\.','')=regexp_replace(lower(c.website_domain),'^www\.','')
    AND EXISTS(SELECT 1 FROM public.network_company_claims cl
      JOIN public.organization_memberships m ON m.organization_id=cl.organization_id
      WHERE cl.network_company_id=c.id AND cl.organization_id=s.organization_id
        AND cl.status='approved' AND cl.proof_status='verified' AND cl.proof_verified_at IS NOT NULL
        AND cl.revoked_at IS NULL AND m.user_id=s.submitted_by AND m.role='admin' AND m.status='active')
    AND EXISTS(SELECT 1 FROM public.network_company_role_assignments a
      JOIN public.network_company_roles r ON r.id=a.role_id
      WHERE a.company_id=c.id AND r.canonical_key='producer' AND r.status='active')
), rows AS (
  SELECT p.id,p.catalog_id,p.company_id,p.document_sha256,p.source_locator,p.source_page,p.source_line,
    p.source_line_sha256,p.standard,p.grade,p.shape,p.dimensions_mm,p.evidence_status,p.extraction_method,p.observed_at,
    NULL::jsonb AS verification
  FROM eligible e JOIN private.network_producer_catalog_pdf_candidates p ON
    e.document_format='pdf' AND p.catalog_id=e.catalog_id AND p.company_id=e.company_id AND p.document_sha256=e.document_sha256
  WHERE p.evidence_status='pending_verification'
  UNION ALL
  SELECT c.id,c.catalog_id,c.company_id,c.document_sha256,c.source_locator,NULL::int,NULL::int,
    NULL::text,c.standard,c.grade,c.shape,c.dimensions_mm,c.evidence_status,NULL::text,c.observed_at,
    CASE WHEN v.candidate_row_id IS NULL THEN NULL ELSE jsonb_build_object(
      'candidate_row_id',v.candidate_row_id,'catalog_id',v.catalog_id,'company_id',v.company_id,
      'document_sha256',v.document_sha256,'source_locator',v.source_locator,'verification_method',v.verification_method,
      'evidence_status',v.evidence_status,'verified_at',v.verified_at,'stale_at',v.stale_at) END
  FROM eligible e JOIN private.network_producer_catalog_candidate_rows c ON
    e.document_format='csv' AND c.catalog_id=e.catalog_id AND c.company_id=e.company_id AND c.document_sha256=e.document_sha256
  LEFT JOIN private.network_producer_catalog_verifications v ON v.candidate_row_id=c.id
  WHERE c.evidence_status='pending_verification'
), bounded AS (
  SELECT * FROM rows ORDER BY source_locator,id LIMIT 161
)
SELECT COALESCE((
  SELECT jsonb_build_object(
    'contract','super-ai1-c2-canonical-snapshot-v1','status','eligible',
    'grant',jsonb_build_object('catalog_id',e.catalog_id,'company_id',e.company_id,'document_sha256',e.document_sha256,
      'source_url',e.source_url,'edition',e.edition,'document_format',e.document_format,'rights',e.rights,
      'verification_method',e.verification_method,'verified_at',e.verified_at,'expires_at',e.expires_at,
      'status',e.status,'revoked_at',e.revoked_at),
    'submission',jsonb_build_object('catalog_id',e.catalog_id,'company_id',e.company_id,'document_sha256',e.document_sha256,
      'source_url',e.source_url,'edition',e.edition,'document_format',e.document_format,'state',e.submission_state,
      'uploaded_at',e.uploaded_at,'source_checked_at',e.source_checked_at,'source_match_sha256',e.source_match_sha256,'withdrawn_at',e.withdrawn_at),
    'producer',jsonb_build_object('id',e.company_id,'name',e.legal_name,'website_domain',e.website_domain,
      'country_code',e.country_code,'publication_status',e.publication_status,'archived_at',e.archived_at,
      'role_active',true,'owner_authority_current',true),
    'rows',COALESCE((SELECT jsonb_agg(to_jsonb(b) ORDER BY b.source_locator,b.id) FROM bounded b),'[]'::jsonb)
  ) FROM eligible e
),jsonb_build_object('contract','super-ai1-c2-canonical-snapshot-v1','status','ineligible')) AS snapshot;
