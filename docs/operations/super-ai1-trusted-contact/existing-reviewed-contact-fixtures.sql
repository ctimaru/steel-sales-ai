-- SELECT-only synthetic rows; substitute the actual reviewed predicate.
-- All entities and mailboxes are fictitious, no INSERT, UPDATE or DELETE.
WITH cases(n,scenario,expected) AS (VALUES
 (1,'valid',true),(2,'revoked',false),(3,'stale',false),(4,'third_party',false),
 (5,'personal_mailbox',false),(6,'privacy_page',false),(7,'wrong_company',false),
 (8,'wrong_contact',false),(9,'wrong_email',false),(10,'missing_event',false),
 (11,'wrong_actor',false),(12,'changed_assertion',false),(13,'expired_review',false),
 (14,'suppressed',false),(15,'prior_personal',false),(16,'prior_pending',false),
 (17,'system_actor',false),(18,'review_before_evidence',false),(19,'wrong_event_note',false),
 (20,'already_verified',false),(21,'wrong_domain',false),(22,'query_only_path',false),
 (23,'rejected_assertion',false),(24,'event_expiry_mismatch',false)
), base AS (
 SELECT n,scenario,expected,
 ('11111111-1111-4111-8111-'||lpad(n::text,12,'0'))::uuid AS company_id,
 ('22222222-2222-4222-8222-'||lpad(n::text,12,'0'))::uuid AS contact_id,
 ('33333333-3333-4333-8333-'||lpad(n::text,12,'0'))::uuid AS assertion_id,
 ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid AS actor_id,
 CASE WHEN scenario='personal_mailbox' THEN 'mario.rossi' ELSE 'sales' END||'@tci-fixture-'||n||'.invalid' AS email,
 'tci-fixture-'||n||'.invalid' AS domain,
 now()-interval '2 hours' AS verified,
 now()-interval '1 hour' AS reviewed,
 now()+interval '10 months' AS expires
 FROM cases
), data AS (
 SELECT *, CASE WHEN scenario='wrong_domain' THEN 'https://other.invalid/contact'
                WHEN scenario='privacy_page' THEN 'https://'||domain||'/privacy'
                WHEN scenario='query_only_path' THEN 'https://'||domain||'/about?next=/contact'
                ELSE 'https://'||domain||'/contact/' END AS source,
 'TCI.E2.EXISTING source_assertion='||assertion_id::text AS expected_note
 FROM base
), fixture_companies AS (
 SELECT company_id AS id,'published'::text AS publication_status,NULL::timestamptz AS archived_at,domain AS website_domain FROM data
), fixture_contacts AS (
 SELECT contact_id AS id,company_id,email,'published'::text AS publication_status,NULL::timestamptz AS archived_at,
 'sales'::text AS contact_type,CASE WHEN scenario='already_verified' THEN 'verified' ELSE 'unverified' END AS verification_status,
 'company_channel'::text AS privacy_classification,'not_applicable_company_data'::text AS privacy_legal_basis,
 'not_required'::text AS lia_status,'not_required'::text AS art14_status,
 CASE WHEN scenario='system_actor' THEN 'system' ELSE 'platform' END AS privacy_review_actor_type,
 CASE WHEN scenario='system_actor' THEN NULL ELSE actor_id END AS privacy_reviewed_by,
 CASE WHEN scenario='review_before_evidence' THEN verified-interval '1 second' ELSE reviewed END AS privacy_reviewed_at,
 CASE WHEN scenario='expired_review' THEN now()-interval '1 second' ELSE expires END AS privacy_review_expires_at,
 CASE WHEN scenario='changed_assertion' THEN 'TCI.E2.EXISTING source_assertion=55555555-5555-4555-8555-555555555555' ELSE expected_note END AS privacy_review_note
 FROM data
), fixture_registry AS (
 SELECT company_id,email,assertion_id AS source_assertion_id,source AS source_reference,
 CASE WHEN scenario='stale' THEN now()-interval '13 months' ELSE verified END AS verified_at,
 CASE WHEN scenario='revoked' THEN now() ELSE NULL END AS revoked_at
 FROM data
), fixture_assertions AS (
 SELECT assertion_id AS id,'company'::text AS entity_type,company_id AS entity_id,
 'netcontact1_verified_company_mailbox'::text AS field_path,'public_web'::text AS source_type,
 'platform_verified'::text AS ownership_type,CASE WHEN scenario='rejected_assertion' THEN 'rejected' ELSE 'accepted' END AS review_state,
 0.99::numeric AS confidence,CASE WHEN scenario='stale' THEN now()-interval '13 months 1 day' ELSE verified-interval '1 minute' END AS captured_at,
 jsonb_build_object('email',email,'evidence_scope',CASE WHEN scenario='third_party' THEN 'third_party_exact' ELSE 'first_party_exact' END,
   'mailbox_domain',domain,'source_host',split_part(regexp_replace(source,'^https://',''),'/',1)) AS asserted_value,
 source AS source_reference FROM data
), fixture_events AS (
 SELECT 'network_contact'::text AS subject_type,d.contact_id AS subject_id,'contact_privacy_reviewed'::text AS action,
 'platform'::text AS actor_type,CASE WHEN d.scenario='wrong_actor' THEN '99999999-9999-4999-8999-999999999999'::uuid ELSE d.actor_id END AS actor_user_id,
 nc.privacy_reviewed_at AS occurred_at,CASE WHEN d.scenario='wrong_event_note' THEN 'other review' ELSE nc.privacy_review_note END AS note,
 jsonb_build_object('publication_status',CASE WHEN d.scenario='prior_pending' THEN 'pending_review' ELSE 'published' END,
 'privacy_classification',CASE WHEN d.scenario='prior_personal' THEN 'personal_contact' ELSE 'company_channel' END,
 'privacy_legal_basis','not_applicable_company_data','lia_status','not_required','art14_status','not_required') AS before_state,
 jsonb_build_object('publication_status','published','privacy_classification','company_channel','privacy_legal_basis','not_applicable_company_data',
 'lia_status','not_required','art14_status','not_required','privacy_review_actor_type','platform',
 'privacy_review_expires_at',CASE WHEN d.scenario='event_expiry_mismatch' THEN nc.privacy_review_expires_at+interval '1 day' ELSE nc.privacy_review_expires_at END) AS after_state
 FROM data d JOIN fixture_contacts nc ON nc.id=d.contact_id WHERE d.scenario<>'missing_event'
), fixture_suppressions AS (SELECT email AS email_normalized FROM data WHERE scenario='suppressed'),
requests AS (
 SELECT scenario,expected,n,
 CASE WHEN scenario='wrong_company' THEN 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid ELSE company_id END AS request_company,
 CASE WHEN scenario='wrong_contact' THEN 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid ELSE contact_id END AS request_contact,
 CASE WHEN scenario='wrong_email' THEN 'other@'||domain ELSE email END AS request_email FROM data
), results AS (SELECT x.n,x.scenario,x.expected,(__CANDIDATE_PREDICATE__) AS actual FROM requests x)
SELECT n,scenario,expected,actual FROM results ORDER BY n;
