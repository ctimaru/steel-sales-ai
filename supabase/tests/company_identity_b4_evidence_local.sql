-- B4 synthetic integration, all writes rolled back.
-- NET-IT-AUTO3: isolated real Postgres first-party facts-only autonomous
-- publication with explicit Owner grant and zero fabricated human approvals.
BEGIN;
CREATE OR REPLACE FUNCTION pg_temp.auto3_assert(ok boolean,msg text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF NOT coalesce(ok,false) THEN
 RAISE EXCEPTION 'NET-IT-AUTO3: %',msg; END IF;
END $$;

SELECT pg_temp.auto3_assert(
 (SELECT enabled FROM private.net_it_auto3_policy WHERE singleton=true) IS FALSE,
 'second delegation must always start OFF'
);
SELECT pg_temp.auto3_assert(
 NOT has_function_privilege('anon','public.net_it_auto3_set_policy(boolean,integer,integer,boolean,text)','EXECUTE')
 AND NOT has_function_privilege('service_role','private.net_it_auto3_release(integer,boolean)','EXECUTE')
 AND NOT has_function_privilege('authenticated','private.net_it_auto3_release(integer,boolean)','EXECUTE'),
 'clients/service_role must not impersonate maintenance agent'
);
SELECT pg_temp.auto3_assert(
 (private.net_it_auto3_release(10,false)->>'status')='delegation_disabled',
 'zero publication prior to real owner grant'
);

DO $owner$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.platform_user_roles
    WHERE role='platform_superadmin' AND status='active') THEN
  INSERT INTO auth.users(id,email,email_confirmed_at)
  VALUES('00000000-0000-0000-0000-000000018000'::uuid,
         'auto3-owner@example.test',now()) ON CONFLICT(id) DO NOTHING;
  INSERT INTO public.platform_user_roles(user_id,role,status,granted_by,reason)
  VALUES('00000000-0000-0000-0000-000000018000'::uuid,
    'platform_superadmin','active',NULL,'AUTO3 test owner in rollback');
 END IF;
END $owner$;
SELECT user_id owner_id FROM public.platform_user_roles
WHERE role='platform_superadmin' AND status='active' LIMIT 1 \gset

-- One-time owner authorization of factual-only risk policy.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',:'owner_id',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT public.net_it_auto3_set_policy(
 true,1,30,true,
 'Local fixture only: the owner grants machine processing of minimal factual first-party public company names and domain names, retaining all restrictions, with daily cap one, zero copied text and immediate revocation.'
) AS owner_grant \gset
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','',true);
SELECT set_config('request.jwt.claim.role','',true);
SELECT pg_temp.auto3_assert(
 (:'owner_grant'::jsonb->>'enabled')::boolean,
 'Owner must activate narrow factual policy explicitly'
);

INSERT INTO auth.users(id,email,email_confirmed_at)
VALUES('00000000-0000-0000-0000-000000018001'::uuid,
       'auto3-source-fixture@example.test',now()) ON CONFLICT(id) DO NOTHING;
SELECT gen_random_uuid() run_id \gset
INSERT INTO public.network_company_discovery_runs(
 id,requested_by,country_code,seed_urls,status,source_type,source_reference,label
) VALUES(
 :'run_id'::uuid,'00000000-0000-0000-0000-000000018001'::uuid,
 'IT','["https://auto3-ci.example.test/"]'::jsonb,
 'queued','web_search_curated','NET-IT-AUTO3 isolated','Auto3 first-party facts CI'
);

INSERT INTO public.network_company_discovery_candidates(
 id,run_id,source_url,canonical_domain,website_url,legal_name,
 country_code,vat_id,role_keys,subtype_keys,product_relations,
 evidence,source_urls,match_signals,confidence,quality_flags
) VALUES(
 '00000000-0000-0000-0000-000000018002'::uuid,:'run_id'::uuid,
 'https://auto3-ci.example.test/chi-siamo','auto3-ci.example.test',
 'https://auto3-ci.example.test/','AUTO3 Metalworking S.r.l.',
 'IT','AUTO3TEST019',
 ARRAY['processor_service_provider']::text[],ARRAY['fabricator']::text[],
 '[{"product":"steel_tube"}]'::jsonb,
 '[{"url":"https://auto3-ci.example.test/chi-siamo","snippet":"Synthetic first-party company identity data"}]'::jsonb,
 '["https://auto3-ci.example.test/chi-siamo"]'::jsonb,'[]'::jsonb,
 0.96,ARRAY['product_scope_not_verified']::text[]
);

-- Independent server reviewer records identity evidence, NOT rights approval.
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',true);
SELECT public.net_it_auto2_record(
 '00000000-0000-0000-0000-000000018002'::uuid,
 'net-it-auto2-firstparty-v1','identity_supported','{}'::text[],
 'auto3-ci.example.test',true,'AUTO3 Metalworking S.r.l.',
 'https://auto3-ci.example.test/chi-siamo',
 repeat('b',64),0.94,NULL,'unknown'
) AS evidence \gset
RESET ROLE;
SELECT set_config('request.jwt.claim.role','',true);
SELECT pg_temp.auto3_assert(
 (:'evidence'::jsonb->>'verdict')='identity_supported',
 'first-party AI evidence must be registered without human review'
);

-- Try to forge an agent publication while the Owner policy is enabled,
-- but without an exact private AUTO3 attestation: PA1.5 MUST reject it.
SAVEPOINT no_agent_attestation;
INSERT INTO public.network_companies(
 legal_name,country_code,website_url,website_domain,
 publication_status,claimed_status,verification_status
) VALUES (
 'AUTO3 Metalworking S.r.l.','IT','https://auto3-ci.example.test/',
 'auto3-ci.example.test','published','unclaimed','unverified'
) RETURNING id AS fake_company_id \gset
DO $reject_without_proof$
BEGIN
 UPDATE public.network_company_discovery_candidates
 SET review_status='published',
     publication_actor_type='delegated_agent',
     promoted_company_id=(SELECT id FROM public.network_companies
       WHERE website_domain='auto3-ci.example.test' LIMIT 1),
     reviewed_at=now(),reviewed_by=NULL
 WHERE id='00000000-0000-0000-0000-000000018002'::uuid;
 RAISE EXCEPTION 'PA1.5 unexpectedly accepted a forged agent release';
EXCEPTION WHEN SQLSTATE '42501' THEN
 NULL;  -- expected: PA1.5 insists on exact attestation and evidence
END
$reject_without_proof$;
ROLLBACK TO SAVEPOINT no_agent_attestation;
SELECT pg_temp.auto3_assert(
 (SELECT count(*) FROM public.network_companies
   WHERE website_domain='auto3-ci.example.test')=0,
 'unattested synthetic company rollback must remove all possible duplicates'
);

SELECT private.net_it_auto3_release(10,true) AS preflight \gset
SELECT pg_temp.auto3_assert(
 (:'preflight'::jsonb->>'ready')::integer=1
 AND (:'preflight'::jsonb->>'published')::integer=0,
 'preflight confirms one first-party fact-only profile and zero mutation'
);
SELECT private.net_it_auto3_release(10,false) AS commit_result \gset
SELECT pg_temp.auto3_assert(
 (:'commit_result'::jsonb->>'published')::integer=1
 AND (:'commit_result'::jsonb->>'daily_published')::integer=1,
 'automatic publisher must release one company within cap'
);
SELECT pg_temp.auto3_assert(
 (SELECT count(*) FROM public.network_companies n
  WHERE n.website_domain='auto3-ci.example.test' AND n.country_code='IT'
   AND n.publication_status='published' AND n.claimed_status='unclaimed'
   AND n.verification_status='unverified')=1,
 'only minimal unclaimed/unverified factual profile is published'
);
SELECT pg_temp.auto3_assert(
 (SELECT count(*) FROM public.network_company_discovery_candidates
  WHERE id='00000000-0000-0000-0000-000000018002'::uuid
    AND publication_actor_type='delegated_agent' AND reviewed_by IS NULL
    AND review_status='published' AND governance_status='unreviewed')=1,
 'the machine is never misrepresented as a human source reviewer'
);
SELECT pg_temp.auto3_assert(
 (SELECT count(*) FROM public.network_company_discovery_runs
  WHERE id=:'run_id'::uuid AND governance_status='unreviewed'
    AND governance_reviewed_by IS NULL)=1,
 'agent policy never fabricates an approved source or license'
);
SELECT pg_temp.auto3_assert(
 (SELECT count(*) FROM private.net_it_auto3_publications
  WHERE candidate_id='00000000-0000-0000-0000-000000018002'::uuid
  AND actor_type='delegated_agent')=1,
 'machine proof and owner authorization must be auditable'
);
SELECT pg_temp.auto3_assert(
 (SELECT enabled FROM private.net_pipeline1b2_settings
  WHERE singleton=true) IS FALSE,
 'historic global publisher stays disabled'
);
SELECT pg_temp.auto3_assert(
 (private.net_it_auto3_release(10,false)->>'status')='daily_limit_reached',
 'daily cap cannot be bypassed'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',:'owner_id',true);
SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT public.net_it_auto3_set_policy(false) AS revocation \gset
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','',true);
SELECT set_config('request.jwt.claim.role','',true);
SELECT pg_temp.auto3_assert(
 (private.net_it_auto3_release(10,false)->>'status')='delegation_disabled',
 'owner revocation blocks next run'
);
SELECT pg_temp.auto3_assert(
 (SELECT count(*) FROM private.net_it_auto3_events
  WHERE event_kind IN ('owner_grant','agent_release','owner_revoke'))=3,
 'all three events must have separate attribution'
);

-- B4 synthetic assessment extension; actual AUTO3 fixture above.
SELECT company_id AS b4_company,evidence_id AS b4_evidence
 FROM private.net_it_auto3_publications WHERE candidate_id='00000000-0000-0000-0000-000000018002' \gset
SELECT gen_random_uuid() AS b4_org,gen_random_uuid() AS b4_claim,gen_random_uuid() AS b4_link,
 gen_random_uuid() AS b4_correction,gen_random_uuid() AS b4_event \gset
INSERT INTO public.organizations(id,name,slug,created_by,country_code,industry)
 VALUES(:'b4_org','B4 synthetic owner','b4-synthetic-owner',:'owner_id','IT','steel');
INSERT INTO public.organization_memberships(organization_id,user_id,role,status,is_default)
 VALUES(:'b4_org',:'owner_id','admin','active',true);
UPDATE public.network_companies SET claimed_status='claimed' WHERE id=:'b4_company';
INSERT INTO public.network_company_claims(id,network_company_id,organization_id,requested_by,status,
 reviewed_by,reviewed_at,proof_method,proof_status,proof_verified_by,proof_verified_at)
 VALUES(:'b4_claim',:'b4_company',:'b4_org',:'owner_id','approved',:'owner_id',now(),
 'manual_review','verified',:'owner_id',now());
INSERT INTO public.organization_network_company_links(id,organization_id,network_company_id,claim_id,linked_by,link_status)
 VALUES(:'b4_link',:'b4_org',:'b4_company',:'b4_claim',:'owner_id','active');
INSERT INTO private.company_identity_owner_corrections(id,organization_id,network_company_id,claim_id,link_id,
 actor_user_id,request_key,field_key,previous_value,proposed_value,source_kind)
 VALUES(:'b4_correction',:'b4_org',:'b4_company',:'b4_claim',:'b4_link',:'owner_id',gen_random_uuid(),
 'legal_name','AUTO3 Metalworking S.r.l.','AUTO3 Revised Metalworking S.r.l.','owner_declaration');
INSERT INTO private.company_identity_owner_decisions(id,correction_id,actor_user_id,event_key,event_no,event_kind)
 VALUES(:'b4_event',:'b4_correction',:'owner_id',gen_random_uuid(),1,'submitted');
SELECT md5(to_jsonb(n)::text) AS b4_before FROM public.network_companies n WHERE id=:'b4_company' \gset

SELECT pg_temp.auto3_assert(
 NOT has_function_privilege('authenticated','private.company_identity_b4_prepare(uuid)','EXECUTE')
 AND NOT has_function_privilege('anon','private.company_identity_b4_prepare(uuid)','EXECUTE')
 AND NOT has_function_privilege('service_role','private.company_identity_b4_record(uuid,text)','EXECUTE')
 AND NOT has_table_privilege('authenticated','private.company_identity_b4_assessments','SELECT')
 AND (SELECT relrowsecurity FROM pg_class WHERE oid='private.company_identity_b4_assessments'::regclass),
 'B4 maintenance-only and RLS ledger');

SELECT private.company_identity_b4_prepare(:'b4_correction') AS b4_old \gset
SELECT pg_temp.auto3_assert(
 :'b4_old'::jsonb->>'status'='historical_only'
 AND (:'b4_old'::jsonb->'counts'->>'historical_conflicts')::integer=1
 AND :'b4_old'::jsonb->>'ai_used'='false'
 AND :'b4_old'::jsonb->>'legal_identity_verified'='false',
 'B4 old evidence is historical, not rejection or legal verification');
SELECT private.company_identity_b4_record(:'b4_correction',:'b4_old'::jsonb->>'snapshot_hash') AS b4_saved \gset
SELECT private.company_identity_b4_record(:'b4_correction',:'b4_old'::jsonb->>'snapshot_hash') AS b4_replay \gset
SELECT pg_temp.auto3_assert(:'b4_saved'::jsonb->>'assessment_id'=:'b4_replay'::jsonb->>'assessment_id'
 AND :'b4_replay'::jsonb->>'replayed'='true','B4 idempotent assessment receipt');

-- Synthetic later observation for the same exact candidate (no hosted fetch).
INSERT INTO private.net_it_auto2_evidence(candidate_id,source_run_id,reviewed_at,reviewer_kind,
 reviewer_version,verdict,reason_codes,observed_domain,matched_company_name,observed_business_name,
 company_page_url,page_evidence_hash,source_terms_url,source_rights_state,identity_confidence,evidence)
SELECT candidate_id,source_run_id,clock_timestamp(),reviewer_kind,'net-it-auto2-firstparty-v4',
 'identity_supported',reason_codes,observed_domain,true,'AUTO3 Revised Metalworking S.r.l.',
 company_page_url,repeat('c',64),source_terms_url,'unknown',0.94,evidence
 FROM private.net_it_auto2_evidence WHERE id=:'b4_evidence';
SELECT private.company_identity_b4_prepare(:'b4_correction') AS b4_fresh \gset
SELECT pg_temp.auto3_assert(:'b4_fresh'::jsonb->>'status'='corroborated'
 AND :'b4_fresh'::jsonb->>'reliability'='moderate'
 AND :'b4_fresh'::jsonb->>'snapshot_hash'<>:'b4_old'::jsonb->>'snapshot_hash',
 'B4 later first-party evidence supports the proposal, no legal proof');
DO $stale$
BEGIN
 PERFORM private.company_identity_b4_record(
  (SELECT id FROM private.company_identity_owner_corrections WHERE field_key='legal_name' AND proposed_value='AUTO3 Revised Metalworking S.r.l.'),
  (SELECT snapshot_hash FROM private.company_identity_b4_assessments LIMIT 1));
 RAISE EXCEPTION 'B4 stale snapshot accepted';
EXCEPTION WHEN serialization_failure THEN NULL;
END $stale$;
SELECT private.company_identity_b4_record(:'b4_correction',:'b4_fresh'::jsonb->>'snapshot_hash') AS b4_fresh_saved \gset

-- Stored VIES observation of a DIFFERENT name, same exact receipt/candidate.
INSERT INTO private.net_it_auto2_evidence(candidate_id,source_run_id,reviewed_at,reviewer_kind,
 reviewer_version,verdict,reason_codes,observed_domain,matched_company_name,observed_business_name,
 company_page_url,page_evidence_hash,source_terms_url,source_rights_state,identity_confidence,evidence)
SELECT candidate_id,source_run_id,clock_timestamp(),reviewer_kind,'net-it-vies1-v1',
 'identity_supported',reason_codes,observed_domain,true,'AUTO3 Different Metalworking S.r.l.',
 company_page_url,repeat('d',64),source_terms_url,'unknown',0.96,
 jsonb_build_object('vat_id','IT12345678901','vies_registered_name','AUTO3 Different Metalworking S.r.l.')
 FROM private.net_it_auto2_evidence WHERE id=:'b4_evidence';
SELECT private.company_identity_b4_prepare(:'b4_correction') AS b4_mixed \gset
SELECT pg_temp.auto3_assert(:'b4_mixed'::jsonb->>'status'='mixed'
 AND (:'b4_mixed'::jsonb->'counts'->>'fresh_matches')::integer=1
 AND (:'b4_mixed'::jsonb->'counts'->>'fresh_conflicts')::integer=1,
 'B4 contradictory first-party/VIES observations retained');
SELECT private.company_identity_b4_record(:'b4_correction',:'b4_mixed'::jsonb->>'snapshot_hash') AS b4_mixed_saved \gset


-- B4.B actual shared budget functions. Everything is a synthetic receipt in
-- this rollback transaction, not a provider request or proof of actual spend.
SELECT (:'b4_mixed_saved'::jsonb->>'assessment_id') AS b4b_assessment \gset
SELECT pg_temp.auto3_assert(
 NOT has_function_privilege('authenticated','private.company_identity_b4b_reserve(uuid,uuid,text)','EXECUTE')
 AND NOT has_function_privilege('service_role','private.sss_ai_budget_reserve_core(uuid,text,text,timestamptz,text)','EXECUTE')
 AND NOT has_function_privilege('anon','private.company_identity_b4b_authorize(uuid,uuid,bigint,text,text,text,timestamptz,timestamptz)','EXECUTE')
 AND NOT has_table_privilege('authenticated','private.company_identity_b4b_advisories','SELECT'),
 'B4B maintenance boundary');
SELECT pg_temp.auto3_assert(private.company_identity_b4b_reserve(:'b4b_assessment',gen_random_uuid(),repeat('b',64)) IS NULL,
 'B4B starts disabled');
SELECT pg_temp.auto3_assert(NOT private.company_identity_b4b_authorize(gen_random_uuid(),:'owner_id',0,
 'lwrrrphakpbjhbzljqhn',repeat('b',64),repeat('c',64),clock_timestamp()+interval '1 day',clock_timestamp()+interval '1 hour'),
 'B4B cannot preempt initial EU pilot');
SELECT pg_temp.auto3_assert(private.net_eu_engine1_ai_authorize(gen_random_uuid(),:'owner_id',0,
 'lwrrrphakpbjhbzljqhn',repeat('a',64),repeat('d',64),clock_timestamp()+interval '1 day',clock_timestamp()+interval '1 hour'),
 'B4B original EU authorize preserved');
SELECT private.net_eu_engine1_ai_reserve(gen_random_uuid(),repeat('1',64),repeat('2',64),clock_timestamp()+interval '4 minutes',repeat('a',64)) AS b4b_eu \gset
SELECT pg_temp.auto3_assert(:'b4b_eu'::jsonb->>'scope'='net-eu-g2',
 'B4B original EU reservation contract preserved');
SELECT pg_temp.auto3_assert(private.company_identity_b4b_reserve(:'b4b_assessment',gen_random_uuid(),repeat('a',64)) IS NULL
 AND private.company_identity_b4b_claim((:'b4b_eu'::jsonb->>'id')::uuid,repeat('1',64),repeat('a',64)) IS NULL,
 'B4B no borrowing EU scope');
SELECT private.net_eu_engine1_ai_claim((:'b4b_eu'::jsonb->>'id')::uuid,repeat('1',64),repeat('a',64)) AS b4b_eu_token \gset
SELECT pg_temp.auto3_assert(private.net_eu_engine1_ai_record((:'b4b_eu'::jsonb->>'id')::uuid,repeat('1',64),:'b4b_eu_token',
 'response_received','synthetic-eu-generation',800,100,true),'B4B EU synthetic receipt');
SELECT pg_temp.auto3_assert(NOT private.company_identity_b4b_authorize(gen_random_uuid(),:'owner_id',1,
 'lwrrrphakpbjhbzljqhn',repeat('b',64),repeat('c',64),clock_timestamp()+interval '1 day',clock_timestamp()+interval '1 hour'),
 'B4B cannot switch with unresolved EU receipt');
SELECT pg_temp.auto3_assert(private.net_eu_engine1_ai_reconcile((:'b4b_eu'::jsonb->>'id')::uuid,
 'synthetic-eu-generation',repeat('a',64),0.00123456789,repeat('e',64)),'B4B original cost reconciliation');
-- Three further pre-claim cancellations consume the same daily attempt cap.
DO $shared_daily$
DECLARE r jsonb; i integer;
BEGIN
 FOR i IN 3..5 LOOP
  r:=private.net_eu_engine1_ai_reserve(gen_random_uuid(),repeat(i::text,64),repeat(i::text,64),
    clock_timestamp()+interval '4 minutes',repeat('a',64));
  IF r IS NULL OR NOT private.net_eu_engine1_ai_record((r->>'id')::uuid,r->>'digest',NULL,'not_sent',NULL,NULL,NULL,false)
  THEN RAISE EXCEPTION 'B4B synthetic EU attempt failed'; END IF;
 END LOOP;
END $shared_daily$;
SELECT pg_temp.auto3_assert(private.net_eu_engine1_ai_pause(1),'B4B EU trial paused');
SELECT pg_temp.auto3_assert(NOT private.company_identity_b4b_authorize(gen_random_uuid(),:'owner_id',2,
 'ecrafjdummcdfycznitx',repeat('b',64),repeat('c',64),clock_timestamp()+interval '1 day',clock_timestamp()+interval '1 hour'),
 'B4B production target rejected');
SELECT pg_temp.auto3_assert(private.company_identity_b4b_authorize(gen_random_uuid(),:'owner_id',2,
 'lwrrrphakpbjhbzljqhn',repeat('b',64),repeat('c',64),clock_timestamp()+interval '1 day',clock_timestamp()+interval '1 hour'),
 'B4B separate scope approval');
SELECT pg_temp.auto3_assert(private.net_eu_engine1_ai_reserve(gen_random_uuid(),repeat('6',64),repeat('6',64),
 clock_timestamp()+interval '4 minutes',repeat('b',64)) IS NULL,'B4B EU cannot borrow B4 trial');
SELECT pg_temp.auto3_assert(private.company_identity_b4b_reserve((:'b4_old'::jsonb->>'correction_id')::uuid,gen_random_uuid(),repeat('b',64)) IS NULL
 AND private.company_identity_b4b_reserve((:'b4_fresh_saved'::jsonb->>'assessment_id')::uuid,gen_random_uuid(),repeat('b',64)) IS NULL,
 'B4B wrong or stale assessment rejected');
SELECT private.company_identity_b4b_reserve(:'b4b_assessment',gen_random_uuid(),repeat('b',64)) AS b4b_permit \gset
SELECT pg_temp.auto3_assert(:'b4b_permit'::jsonb->>'scope'='company-identity-b4'
 AND (:'b4b_permit'::jsonb->>'reservedMicrousd')::int=25000
 AND (:'b4b_permit'::jsonb->>'maxInputTokens')::int=1024
 AND (:'b4b_permit'::jsonb->>'maxOutputTokens')::int=160
 AND (:'b4b_permit'::jsonb->'packet'->>'status')='mixed'
 AND (:'b4b_permit'::jsonb->'packet')::text !~ '(AUTO3|https://|correction_id|evidence_id|source_reference|owner_note)',
 'B4B one shared reservation, minimized packet');
SELECT (:'b4b_permit'::jsonb->>'id') AS b4b_id,(:'b4b_permit'::jsonb->>'digest') AS b4b_digest \gset
SELECT pg_temp.auto3_assert(private.company_identity_b4b_reserve(:'b4b_assessment',gen_random_uuid(),repeat('b',64)) IS NULL
 AND private.net_eu_engine1_ai_claim(:'b4b_id',:'b4b_digest',repeat('b',64)) IS NULL
 AND private.company_identity_b4b_claim(:'b4b_id',repeat('9',64),repeat('b',64)) IS NULL
 AND private.company_identity_b4b_claim(:'b4b_id',:'b4b_digest',repeat('a',64)) IS NULL,
 'B4B duplicate/foreign scope/digest/key denied');
SELECT private.company_identity_b4b_claim(:'b4b_id',:'b4b_digest',repeat('b',64)) AS b4b_token \gset
SELECT pg_temp.auto3_assert(private.company_identity_b4b_claim(:'b4b_id',:'b4b_digest',repeat('b',64)) IS NULL,
 'B4B claim one-use');
SELECT jsonb_build_object('reason_order',:'b4b_permit'::jsonb->'packet'->'reasons',
 'next_action','review_contradiction') AS b4b_advice \gset
-- A malformed answer retains accounting but cannot create an advisory.
SAVEPOINT b4b_invalid;
SELECT pg_temp.auto3_assert(NOT private.company_identity_b4b_record(:'b4b_id',:'b4b_digest',:'b4b_token',
 'response_received','synthetic-invalid',300,50,'["invented"]'::jsonb),
 'B4B malformed advice rejected without throwing');
SELECT pg_temp.auto3_assert((SELECT state='response_received' AND NOT accepted FROM private.net_eu_engine1_ai_reservations WHERE id=:'b4b_id')
 AND NOT EXISTS(SELECT 1 FROM private.company_identity_b4b_advisories WHERE reservation_id=:'b4b_id'),
 'B4B invalid paid response accounted but not usable');
ROLLBACK TO SAVEPOINT b4b_invalid;
-- Owner withdrawal after dispatch cannot silently accept the result.
SAVEPOINT b4b_withdraw;
INSERT INTO private.company_identity_owner_decisions(correction_id,actor_user_id,event_key,event_no,event_kind,decision_note)
 VALUES(:'b4_correction',:'owner_id',gen_random_uuid(),2,'owner_withdrawn','Synthetic withdrawal during dispatch');
SELECT pg_temp.auto3_assert(NOT private.company_identity_b4b_record(:'b4b_id',:'b4b_digest',:'b4b_token',
 'response_received','synthetic-stale',300,50,:'b4b_advice'::jsonb),
 'B4B stale reply rejected');
SELECT pg_temp.auto3_assert((SELECT state='response_received' AND NOT accepted FROM private.net_eu_engine1_ai_reservations WHERE id=:'b4b_id'),
 'B4B stale receipt still held');
ROLLBACK TO SAVEPOINT b4b_withdraw;
SELECT pg_temp.auto3_assert(NOT private.net_eu_engine1_ai_record(:'b4b_id',:'b4b_digest',:'b4b_token',
 'response_received','synthetic-wrong-scope',300,50,true),'B4B EU settlement cannot accept B4 response');
SELECT pg_temp.auto3_assert(private.company_identity_b4b_record(:'b4b_id',:'b4b_digest',:'b4b_token',
 'response_received','synthetic-b4-generation',300,50,:'b4b_advice'::jsonb),'B4B valid bounded advice persisted');
SELECT pg_temp.auto3_assert(private.company_identity_b4b_read(:'b4b_assessment') IS NULL,
 'B4B no usable advice before provider reconciliation');
SELECT pg_temp.auto3_assert(private.company_identity_b4b_record(:'b4b_id',:'b4b_digest',:'b4b_token',
 'response_received','synthetic-b4-generation',300,50,:'b4b_advice'::jsonb)
 AND NOT private.company_identity_b4b_record(:'b4b_id',:'b4b_digest',:'b4b_token',
 'response_received','synthetic-b4-generation',300,50,:'b4b_advice'::jsonb||'{"next_action":"refresh_independent_source"}'::jsonb),
 'B4B exact receipt replay only');
SAVEPOINT b4b_overrun;
SELECT pg_temp.auto3_assert(private.net_eu_engine1_ai_reconcile(:'b4b_id','synthetic-b4-generation',repeat('b',64),0.03,repeat('f',64)),
 'B4B record actual overrun instead of hiding cost');
SELECT pg_temp.auto3_assert((SELECT overrun AND NOT enabled FROM private.net_eu_engine1_ai_policy WHERE singleton)
 AND private.company_identity_b4b_read(:'b4b_assessment') IS NULL,'B4B global overrun latch');
ROLLBACK TO SAVEPOINT b4b_overrun;
SELECT pg_temp.auto3_assert(private.net_eu_engine1_ai_reconcile(:'b4b_id','synthetic-b4-generation',repeat('b',64),0.002,repeat('f',64)),
 'B4B same provider reconciliation core');
SELECT private.company_identity_b4b_read(:'b4b_assessment') AS b4b_read \gset
SELECT pg_temp.auto3_assert(:'b4b_read'::jsonb->>'status'='mixed'
 AND :'b4b_read'::jsonb->>'ai_used'='true' AND :'b4b_read'::jsonb->>'applied'='false'
 AND :'b4b_read'::jsonb->>'legal_identity_verified'='false'
 AND (SELECT count(*) FROM private.net_eu_engine1_ai_reservations)=5
 AND (SELECT sum(charged_microusd) FROM private.net_eu_engine1_ai_reservations)=3235,
 'B4B one shared counter and exact reconciled cost; synthetic only');
SAVEPOINT b4b_cap;
SELECT pg_temp.auto3_assert(private.net_eu_engine1_ai_pause(3),'B4B pause');
SELECT pg_temp.auto3_assert(private.net_eu_engine1_ai_authorize(gen_random_uuid(),:'owner_id',4,
 'lwrrrphakpbjhbzljqhn',repeat('a',64),repeat('d',64),clock_timestamp()+interval '1 day',clock_timestamp()+interval '1 hour'),
 'B4B EU can obtain a separate new trial');
SELECT pg_temp.auto3_assert(private.net_eu_engine1_ai_reserve(gen_random_uuid(),repeat('6',64),repeat('6',64),
 clock_timestamp()+interval '4 minutes',repeat('a',64)) IS NULL,'B4B same daily cap across trials and purposes');
ROLLBACK TO SAVEPOINT b4b_cap;
\echo COMPANY_IDENTITY_B4B_SHARED_LEDGER_PASS

-- Unsupported registration-number evidence must not be inferred from company VAT.
SELECT gen_random_uuid() AS b4_reg \gset
INSERT INTO private.company_identity_owner_corrections(id,organization_id,network_company_id,claim_id,link_id,
 actor_user_id,request_key,field_key,previous_value,proposed_value,source_kind)
 VALUES(:'b4_reg',:'b4_org',:'b4_company',:'b4_claim',:'b4_link',:'owner_id',gen_random_uuid(),
 'registration_id',(SELECT registration_id FROM public.network_companies WHERE id=:'b4_company'),
 'B4-REG-123','owner_declaration');
INSERT INTO private.company_identity_owner_decisions(correction_id,actor_user_id,event_key,event_no,event_kind)
 VALUES(:'b4_reg',:'owner_id',gen_random_uuid(),1,'submitted');
SELECT pg_temp.auto3_assert(private.company_identity_b4_prepare(:'b4_reg')->>'status'='insufficient',
 'B4 missing registration evidence remains insufficient');
SELECT pg_temp.auto3_assert(private.company_identity_b4_compare('vat_id','IT12345678901','12345678901')='supports'
 AND private.company_identity_b4_compare('vat_id','12345678901','12345678902')='differs'
 AND private.company_identity_b4_compare('vat_id','junk','12345678901')='missing',
 'B4 typed VAT comparison does not imply fiscal validity');

SAVEPOINT b4_rights;
INSERT INTO private.net_it_auto2_evidence(candidate_id,source_run_id,reviewed_at,reviewer_kind,
 reviewer_version,verdict,reason_codes,observed_domain,matched_company_name,observed_business_name,
 company_page_url,page_evidence_hash,source_terms_url,source_rights_state,identity_confidence,evidence)
SELECT candidate_id,source_run_id,clock_timestamp(),reviewer_kind,'net-it-auto2-firstparty-v4',
 'blocked',ARRAY['explicit_reuse_restriction_detected'],observed_domain,false,null,
 company_page_url,repeat('e',64),source_terms_url,'restricts_reuse',0.4,evidence
 FROM private.net_it_auto2_evidence WHERE id=:'b4_evidence';
SELECT pg_temp.auto3_assert(private.company_identity_b4_prepare(:'b4_correction')->>'status'='blocked',
 'B4 restrictive later observation blocks corroboration');
ROLLBACK TO SAVEPOINT b4_rights;

INSERT INTO private.company_identity_owner_decisions(correction_id,actor_user_id,event_key,event_no,event_kind,decision_note)
 VALUES(:'b4_correction',:'owner_id',gen_random_uuid(),2,'owner_withdrawn','Synthetic withdrawal decision');
SELECT pg_temp.auto3_assert(private.company_identity_b4_prepare(:'b4_correction')->>'status'='unavailable',
 'B4 withdrawn correction cannot get another assessment');
SELECT pg_temp.auto3_assert(private.company_identity_b4b_read(:'b4b_assessment') IS NULL,
 'B4B reconciled advisory no longer usable after withdrawal');
DO $immutable$
BEGIN
 BEGIN
  UPDATE private.company_identity_b4_assessments SET assessment='{}'::jsonb;
  RAISE EXCEPTION 'B4 assessment updated';
 EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
 BEGIN
  DELETE FROM private.company_identity_b4_assessments;
  RAISE EXCEPTION 'B4 assessment deleted';
 EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
END $immutable$;
SELECT pg_temp.auto3_assert(
 (SELECT count(*) FROM private.company_identity_b4_assessments WHERE correction_id=:'b4_correction')=3
 AND (SELECT md5(to_jsonb(n)::text) FROM public.network_companies n WHERE id=:'b4_company')=:'b4_before'
 AND (SELECT bool_and(assessment->>'applied'='false' AND assessment->>'ai_used'='false')
      FROM private.company_identity_b4_assessments WHERE correction_id=:'b4_correction'),
 'B4 three immutable assessments, no canonical write or fabricated AI');
\echo COMPANY_IDENTITY_B4_LOCAL_PASS

ROLLBACK;
