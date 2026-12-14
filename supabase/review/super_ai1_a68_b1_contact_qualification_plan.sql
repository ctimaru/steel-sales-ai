-- A.6.8.B.1: READ-ONLY maintenance review, not a migration or public API.
-- psql -X -v ON_ERROR_STOP=1 -v contact_manifest='[{"company_id":"...","contact_id":"..."}]' ...
-- Bind a trusted exact manifest of 1..4 distinct companies and contacts.
-- Run only from the existing authorized maintenance context in a read-only transaction.
-- No mailbox registration, privacy decision, verified flag, RFQ grant or dispatch.
-- The 30-day observation horizon is a proposed conservative pilot admission gate,
-- not a replacement for the existing LR4 review validity or RFQ scope.
WITH requested AS (
  SELECT x.company_id, x.contact_id
  FROM jsonb_to_recordset(:'contact_manifest'::jsonb) AS x(company_id uuid, contact_id uuid)
), manifest AS (
  SELECT count(*) BETWEEN 1 AND 4
    AND count(DISTINCT company_id)=count(*)
    AND count(DISTINCT contact_id)=count(*) AS ok
  FROM requested
), facts AS (
  SELECT r.company_id, r.contact_id, c.updated_at AS contact_revision,
    co.updated_at AS company_revision, c.verification_status,
    v.source_assertion_id AS registry_assertion_id, v.verified_at AS registry_verified_at,
    c.privacy_reviewed_at, c.privacy_review_expires_at,
    (co.id IS NOT NULL AND c.id IS NOT NULL AND c.company_id=co.id
      AND co.publication_status='published' AND co.archived_at IS NULL
      AND c.publication_status='published' AND c.archived_at IS NULL) AS identity_ready,
    (c.privacy_classification='company_channel'
      AND c.privacy_legal_basis='not_applicable_company_data'
      AND c.lia_status='not_required' AND c.art14_status='not_required') AS company_channel,
    (lower(btrim(c.email)) ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
      AND length(c.email)<=254) AS valid_mailbox,
    (EXISTS (SELECT 1 FROM public.buyer_rfq_email_suppressions s
      WHERE s.email_normalized=lower(btrim(c.email)))) AS suppressed,
    (EXISTS (SELECT 1 FROM public.network_company_role_assignments ra
      JOIN public.network_company_roles ro ON ro.id=ra.role_id
      WHERE ra.company_id=co.id AND ro.status='active'
        AND ro.canonical_key=private.netpro1b_module_role('producers'))) AS active_producer,
    (EXISTS (SELECT 1 FROM public.organization_network_company_links l
      WHERE l.network_company_id=co.id AND l.link_status='active')) AS linked_company,
    (v.company_id IS NOT NULL) AS registry_present,
    (v.revoked_at IS NOT NULL) AS registry_revoked,
    (v.verified_at<=now() AND v.verified_at>now()-interval '30 days') AS registry_recent,
    (a.id=v.source_assertion_id AND a.entity_type='company' AND a.entity_id=co.id
      AND a.field_path='netcontact1_verified_company_mailbox'
      AND a.source_type='public_web' AND a.ownership_type='platform_verified'
      AND a.review_state='accepted' AND a.confidence>=0.99
      AND a.captured_at<=v.verified_at AND a.captured_at>now()-interval '30 days'
      AND a.source_reference=v.source_reference
      AND a.asserted_value->>'email'=lower(btrim(c.email))
      AND a.asserted_value->>'evidence_scope'='first_party_exact'
      AND h.source_host IS NOT NULL AND h.company_domain IS NOT NULL
      AND (h.source_host=h.company_domain OR right(h.source_host,length(h.company_domain)+1)='.'||h.company_domain)
      AND (h.mailbox_domain=h.company_domain OR right(h.mailbox_domain,length(h.company_domain)+1)='.'||h.company_domain)
      AND a.asserted_value->>'source_host'=h.source_host
      AND a.asserted_value->>'mailbox_domain'=h.mailbox_domain) AS exact_source_proof,
    (best.network_contact_id=c.id AND best.email=lower(btrim(c.email))) AS canonical_contact,
    (private.lr4_contact_privacy_ready(c.privacy_classification,c.privacy_legal_basis,
        c.lia_status,c.art14_status,c.privacy_review_expires_at)
      AND c.privacy_review_actor_type='platform' AND c.privacy_reviewed_by IS NOT NULL
      AND c.privacy_reviewed_at<=now() AND c.privacy_reviewed_at>=v.verified_at) AS platform_review_current
  FROM requested r
  CROSS JOIN manifest m
  LEFT JOIN public.network_companies co ON co.id=r.company_id
  LEFT JOIN public.network_contacts c ON c.id=r.contact_id AND c.company_id=r.company_id
  LEFT JOIN private.netcontact1_verified_company_mailboxes v
    ON v.company_id=co.id AND v.email=lower(btrim(c.email))
  LEFT JOIN public.network_data_assertions a ON a.id=v.source_assertion_id
  LEFT JOIN LATERAL (
    SELECT nullif(regexp_replace(lower(co.website_domain),'^www\.',''),'') AS company_domain,
      substring(lower(v.source_reference) FROM '^https://([a-z0-9.-]+)(/|$)') AS source_host,
      split_part(lower(btrim(c.email)),'@',2) AS mailbox_domain
  ) h ON true
  LEFT JOIN LATERAL private.rfqh2_best_network_contact(co.id) best ON true
  WHERE m.ok IS TRUE
),
-- BEGIN QUALIFICATION CLASSIFIER (shared with isolated SELECT-only fixtures)
classified AS (
  SELECT f.*,
    CASE
      WHEN identity_ready IS NOT TRUE THEN 'identity_unavailable'
      WHEN company_channel IS NOT TRUE THEN 'company_channel_required'
      WHEN valid_mailbox IS NOT TRUE THEN 'invalid_mailbox'
      WHEN verification_status IS NULL OR verification_status NOT IN ('unverified','pending','verified')
        THEN 'verification_state_blocked'
      WHEN suppressed IS NOT FALSE THEN 'suppressed'
      WHEN active_producer IS NOT TRUE THEN 'producer_role_required'
      WHEN linked_company IS NOT FALSE THEN 'linked_company_separate_route'
      WHEN registry_present IS NOT TRUE THEN 'source_registration_required'
      WHEN registry_revoked IS NOT FALSE THEN 'source_revoked'
      WHEN registry_recent IS NOT TRUE THEN 'source_refresh_required'
      WHEN exact_source_proof IS NOT TRUE THEN 'source_identity_review_required'
      WHEN platform_review_current IS NOT TRUE THEN 'platform_review_required'
      WHEN canonical_contact IS NOT TRUE THEN 'canonical_contact_mismatch'
      WHEN verification_status='verified' THEN 'already_verified_readback'
      ELSE 'reconciliation_candidate'
    END AS disposition
  FROM facts f
)
-- END QUALIFICATION CLASSIFIER
SELECT jsonb_build_object(
  'contract','super-ai1-a68-b1-qualification-plan-v1',
  'manifest_valid',(SELECT ok FROM manifest),
  'mode','read_only',
  'rfq_authorized',false,'apply_authorized',false,
  'rows',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.company_id,c.contact_id)
    FROM classified c),'[]'::jsonb)
) AS plan;
