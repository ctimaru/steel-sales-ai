-- TCI.B/C: read-only evidence contract candidate, not an admission function.
-- Run only against an approved environment with the installed canonical mailbox registry.
-- No data is written, no recipient or personal data is returned, no grants or RFQ behavior change.
-- Scope: published company channels; existing human-reviewed commercial path remains untouched.
WITH checks AS (
  SELECT nc.id,
    COALESCE(c.publication_status='published' AND c.archived_at IS NULL
      AND nc.publication_status='published' AND nc.archived_at IS NULL, false) AS active,
    COALESCE(nc.privacy_classification='company_channel'
      AND nc.privacy_legal_basis='not_applicable_company_data'
      AND nc.lia_status='not_required' AND nc.art14_status='not_required'
      AND nc.privacy_review_actor_type='system' AND nc.privacy_reviewed_by IS NULL
      AND nc.privacy_reviewed_at <= now() AND nc.privacy_review_expires_at > now(), false) AS current_system_review,
    COALESCE(nc.email IS NOT NULL AND nc.email= btrim(nc.email)
      AND lower(nc.email) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      AND NOT EXISTS (SELECT 1 FROM public.buyer_rfq_email_suppressions s
                      WHERE s.email_normalized=lower(nc.email)), false) AS address_clear,
    COALESCE(v.company_id=nc.company_id AND v.email=lower(nc.email)
      AND v.revoked_at IS NULL AND v.verified_at <= now()
      AND v.verified_at > now()-interval '12 months'
      AND v.verified_at <= nc.privacy_reviewed_at, false) AS current_exact_registry,
    COALESCE(a.entity_type='company' AND a.entity_id=nc.company_id
      AND a.field_path='netcontact1_verified_company_mailbox'
      AND a.source_type='public_web' AND a.ownership_type='platform_verified'
      AND a.review_state='accepted' AND a.confidence>=0.99
      AND a.asserted_value->>'email'=v.email
      AND a.asserted_value->>'evidence_scope'='first_party_exact'
      AND a.source_reference=v.source_reference
      AND v.source_reference ~ '^https://[a-zA-Z0-9.-]+(/|$)'
      AND (lower(split_part(regexp_replace(v.source_reference,'^https://',''),'/',1))
           = lower(regexp_replace(c.website_domain,'^www[.]',''))
        OR right(lower(split_part(regexp_replace(v.source_reference,'^https://',''),'/',1)),
                 length(lower(regexp_replace(c.website_domain,'^www[.]','')))+1)
           = '.'||lower(regexp_replace(c.website_domain,'^www[.]','')))
      AND private.netcontact1_domain_matches(v.email,c.website_domain), false) AS first_party_evidence,
    COALESCE(src.entity_type='company' AND src.entity_id=nc.company_id
      AND src.field_path='netcontact1_public_company_channel_exact'
      AND src.source_type='public_web' AND src.ownership_type='platform_verified'
      AND src.review_state IN ('pending','accepted') AND src.confidence>=0.99
      AND src.asserted_value->>'email'=v.email
      AND src.asserted_value->>'verification_assertion_id'=v.source_assertion_id::text
      AND src.source_reference=v.source_reference AND nc.source_reference=v.source_reference, false) AS bound_contact_assertion,
    EXISTS (SELECT 1 FROM public.network_data_governance_events g
      WHERE g.subject_type='network_contact' AND g.subject_id=nc.id
        AND g.action='contact_privacy_reviewed' AND g.actor_type='system'
        AND g.actor_user_id IS NULL AND g.occurred_at=nc.privacy_reviewed_at
        AND g.after_state->>'publication_status'='published'
        AND g.after_state->>'privacy_classification'='company_channel'
        AND g.after_state->>'privacy_legal_basis'='not_applicable_company_data'
        AND g.after_state->>'lia_status'='not_required'
        AND g.after_state->>'art14_status'='not_required'
        AND g.after_state->>'privacy_review_actor_type'='system'
        AND g.after_state->'privacy_review_expires_at'=to_jsonb(nc.privacy_review_expires_at)) AS bound_governance
  FROM public.network_contacts nc
  JOIN public.network_companies c ON c.id=nc.company_id
  LEFT JOIN private.netcontact1_verified_company_mailboxes v
    ON v.company_id=nc.company_id AND v.email=lower(nc.email)
  LEFT JOIN public.network_data_assertions a ON a.id=v.source_assertion_id
  LEFT JOIN public.network_data_assertions src ON src.id=nc.source_assertion_id
  WHERE nc.privacy_classification='company_channel' AND nc.email IS NOT NULL
), fixtures(name,active,current_system_review,address_clear,current_exact_registry,
            first_party_evidence,bound_contact_assertion,bound_governance,expected) AS (
  VALUES ('all evidence present',true,true,true,true,true,true,true,true),
  ('inactive entity',false,true,true,true,true,true,true,false),
  ('expired or absent review',true,false,true,true,true,true,true,false),
  ('suppressed or malformed address',true,true,false,true,true,true,true,false),
  ('missing revoked or stale registry',true,true,true,false,true,true,true,false),
  ('wrong or third-party evidence',true,true,true,true,false,true,true,false),
  ('changed recipient or assertion',true,true,true,true,true,false,true,false),
  ('missing governance event',true,true,true,true,true,true,false,false),
  ('unknown evidence',true,true,true,true,NULL::boolean,true,true,false)
), unified AS (
  SELECT 'live'::text AS kind, NULL::text AS name, NULL::boolean AS expected,
         active,current_system_review,address_clear,current_exact_registry,
         first_party_evidence,bound_contact_assertion,bound_governance FROM checks
  UNION ALL
  SELECT 'fixture',name,expected,active,current_system_review,address_clear,
         current_exact_registry,first_party_evidence,bound_contact_assertion,bound_governance FROM fixtures
), evaluated AS (
  SELECT *, COALESCE(active AND current_system_review AND address_clear
    AND current_exact_registry AND first_party_evidence AND bound_contact_assertion
    AND bound_governance,false) AS evidence_ready_for_review FROM unified
)
SELECT count(*) FILTER(WHERE kind='fixture') AS fixture_cases,
       count(*) FILTER(WHERE kind='fixture' AND evidence_ready_for_review=expected) AS fixture_pass,
       count(*) FILTER(WHERE kind='live' AND active AND current_system_review AND address_clear) AS live_current_system_channels,
       count(*) FILTER(WHERE kind='live' AND active AND current_system_review AND address_clear AND current_exact_registry) AS live_registry_bound,
       count(*) FILTER(WHERE kind='live' AND evidence_ready_for_review) AS live_evidence_ready_for_review,
       false AS commercial_admission_authorized
FROM evaluated;
