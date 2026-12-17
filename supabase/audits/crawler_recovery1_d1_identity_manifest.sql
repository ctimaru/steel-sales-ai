-- CRAWLER-RECOVERY1.D.1: private, read-only manifest for the bounded replay.
-- Save only the returned JSON array to a protected local file, NEVER Git.
-- This SELECT neither claims a candidate nor authorizes restoration/publication.
WITH eligible AS (
  SELECT c.id, c.canonical_domain, c.source_url, c.website_url, c.legal_name,
         c.run_id, c.quality_flags, c.role_keys, c.vat_id IS NOT NULL AS has_vat,
         ev.reviewed_at
  FROM public.network_company_discovery_candidates c
  JOIN public.network_company_discovery_runs r ON r.id=c.run_id
  JOIN private.net_it_seed1_domains s ON s.domain=c.canonical_domain AND s.status='candidate'
  JOIN private.net_it_seed1_index_sources src ON src.id=s.source_id AND src.enabled
    AND src.source_url='https://docs.overturemaps.org/guides/places/#sss-autofeed-v1'
  JOIN private.net_it_overture_provenance p ON p.domain=s.domain AND p.source_id=s.source_id
  JOIN private.net_it_auto2_discards d ON d.candidate_id=c.id AND d.reason='no_company_on_site'
  JOIN LATERAL (
    SELECT e.* FROM private.net_it_auto2_evidence e WHERE e.candidate_id=c.id
    ORDER BY e.reviewed_at DESC,e.id DESC LIMIT 1
  ) ev ON true
  WHERE c.country_code='IT' AND c.review_status='pending_review'
    AND c.governance_status='unreviewed' AND r.governance_status='unreviewed'
    AND r.terms_status IN ('not_checked','unknown')
    AND r.database_rights_status IN ('not_assessed','unknown')
    AND c.source_url ~* '^https://' AND c.website_url ~* '^https://'
    AND c.canonical_domain<>''
    AND lower(split_part(c.source_url,'/',3)) IN (c.canonical_domain,'www.'||c.canonical_domain)
    AND lower(split_part(c.website_url,'/',3)) IN (c.canonical_domain,'www.'||c.canonical_domain)
    AND c.source_url !~ '[?#]' AND c.website_url !~ '[?#]'
    AND NOT coalesce(c.personal_data_detected,false)
    AND cardinality(c.personal_data_fields)=0 AND cardinality(c.role_keys)>0
    AND c.match_company_id IS NULL AND c.promoted_company_id IS NULL
    AND c.match_signals='[]'::jsonb
    AND ev.reviewer_version='net-it-auto2-firstparty-v4' AND ev.verdict='needs_human'
    AND 'no_company_name_on_site'=ANY(ev.reason_codes)
    AND NOT (ev.reason_codes && ARRAY['robots_blocked_or_unavailable','fetch_rejected_or_unavailable','invalid_or_untrusted_domain']::text[])
    AND ev.page_evidence_hash ~ '^[a-f0-9]{64}$' AND ev.source_rights_state='unknown'
    AND NOT ('historical_sole_trader_vat_context'=ANY(c.quality_flags))
    AND p.source_license='CDLA-Permissive-2.0'
    AND private.net_it_legal_name_quality_ok(c.legal_name)
    AND lower(c.legal_name) NOT LIKE '% di %'
    AND NOT EXISTS(SELECT 1 FROM private.net_it_overture4_recovery_attempts t WHERE t.candidate_id=c.id)
    AND NOT EXISTS(SELECT 1 FROM private.net_it_mass11c_recovery_attempts t WHERE t.candidate_id=c.id)
    AND NOT EXISTS(SELECT 1 FROM private.net_it_mass11g_recovery_attempts t WHERE t.candidate_id=c.id)
    AND NOT EXISTS(SELECT 1 FROM private.net_it_auto2_evidence e WHERE e.candidate_id=c.id AND e.verdict='blocked')
    AND NOT EXISTS(SELECT 1 FROM public.network_companies n
      WHERE lower(btrim(n.website_domain))=lower(btrim(c.canonical_domain))
      OR (c.vat_id IS NOT NULL AND n.vat_id=c.vat_id)
      OR (n.country_code='IT' AND lower(btrim(n.legal_name))=lower(btrim(c.legal_name))))
    AND NOT EXISTS(SELECT 1 FROM public.network_netfast3_suppressed_domains sup
      WHERE sup.domain=lower(btrim(c.canonical_domain)))
), unique_domains AS (
  SELECT DISTINCT ON (canonical_domain) * FROM eligible
  ORDER BY canonical_domain,reviewed_at DESC,id
), bounded AS (
  SELECT * FROM unique_domains ORDER BY has_vat DESC,reviewed_at DESC,canonical_domain LIMIT 12
)
SELECT coalesce(jsonb_agg(jsonb_build_object(
  'id',id,'domain',canonical_domain,'url',source_url,'website_url',website_url,
  'company_name',legal_name,'vat',NULL,'source_run_id',run_id,
  'quality_flags',to_jsonb(quality_flags),'role_keys',to_jsonb(role_keys)
) ORDER BY has_vat DESC,reviewed_at DESC,canonical_domain),'[]'::jsonb) AS manifest
FROM bounded;
