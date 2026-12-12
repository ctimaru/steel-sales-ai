WITH eligible AS (
  SELECT g.*, s.state AS submission_state, s.uploaded_at, s.withdrawn_at,
         s.source_checked_at, s.source_match_sha256,
         c.legal_name, c.website_domain, c.country_code, c.publication_status,c.archived_at
  FROM private.network_producer_catalog_grants g
  JOIN private.network_producer_catalog_submissions s ON s.catalog_id=g.catalog_id
    AND s.company_id=g.company_id AND s.document_sha256=g.document_sha256
    AND s.source_url=g.source_url AND s.edition=g.edition AND s.document_format=g.document_format
  JOIN public.network_companies c ON c.id=g.company_id
  WHERE g.status='approved' AND g.revoked_at IS NULL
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

)
SELECT (SELECT count(*)::int FROM private.network_producer_catalog_links) AS links,
       (SELECT count(DISTINCT company_id)::int FROM private.network_producer_catalog_links) AS companies,
       (SELECT count(*)::int FROM private.network_producer_catalog_grants) AS grant_records,
       (SELECT count(*)::int FROM private.network_producer_catalog_submissions) AS submissions,
       (SELECT count(*)::int FROM eligible) AS eligible_catalogs,
       (SELECT count(*)::int FROM eligible WHERE document_format='pdf') AS eligible_pdf,
       (SELECT count(*)::int FROM eligible WHERE document_format='csv') AS eligible_csv;
