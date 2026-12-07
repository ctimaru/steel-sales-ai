-- B4.B: one shared staging AI budget, explicitly scoped trials.
-- Additive extension: do not rewrite the already pinned G2.B1 migration.
-- No activation, authorization, credentials, new spend ledger or schedule.
ALTER TABLE private.net_eu_engine1_ai_trials
 ADD COLUMN purpose text NOT NULL DEFAULT 'net-eu-g2'
 CHECK(purpose IN ('net-eu-g2','company-identity-b4'));

-- Retain existing entrypoints and signatures for EU; move their exact bodies
-- into common private primitives. Both purposes use the original singleton,
-- attempt/month/trial caps, one unresolved slot, reconciliation and overrun latch.
ALTER FUNCTION private.net_eu_engine1_ai_reserve(uuid,text,text,timestamptz,text)
 RENAME TO sss_ai_budget_reserve_core;
ALTER FUNCTION private.net_eu_engine1_ai_claim(uuid,text,text)
 RENAME TO sss_ai_budget_claim_core;
ALTER FUNCTION private.net_eu_engine1_ai_record(uuid,text,uuid,text,text,bigint,bigint,boolean)
 RENAME TO sss_ai_budget_record_core;

CREATE FUNCTION private.net_eu_engine1_ai_reserve(p_request uuid,p_digest text,p_semantic text,p_valid_until timestamptz,p_binding text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE p private.net_eu_engine1_ai_policy%ROWTYPE;
BEGIN
 p:=private.net_eu_engine1_ai_lock();
 IF NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_ai_trials WHERE id=p.active_trial AND purpose='net-eu-g2') THEN RETURN NULL; END IF;
 RETURN private.sss_ai_budget_reserve_core(p_request,p_digest,p_semantic,p_valid_until,p_binding);
END; $fn$;
CREATE FUNCTION private.net_eu_engine1_ai_claim(p_id uuid,p_digest text,p_binding text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $fn$
BEGIN
 PERFORM private.net_eu_engine1_ai_lock();
 IF NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_ai_reservations r
  JOIN private.net_eu_engine1_ai_trials t ON t.id=r.trial_id WHERE r.id=p_id AND t.purpose='net-eu-g2') THEN RETURN NULL; END IF;
 RETURN private.sss_ai_budget_claim_core(p_id,p_digest,p_binding);
END; $fn$;
CREATE FUNCTION private.net_eu_engine1_ai_record(p_id uuid,p_digest text,p_token uuid,p_outcome text,p_generation text,p_input bigint,p_output bigint,p_accepted boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $fn$
BEGIN
 PERFORM private.net_eu_engine1_ai_lock();
 IF NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_ai_reservations r
  JOIN private.net_eu_engine1_ai_trials t ON t.id=r.trial_id WHERE r.id=p_id AND t.purpose='net-eu-g2') THEN RETURN false; END IF;
 RETURN private.sss_ai_budget_record_core(p_id,p_digest,p_token,p_outcome,p_generation,p_input,p_output,p_accepted);
END; $fn$;
REVOKE ALL ON FUNCTION private.sss_ai_budget_reserve_core(uuid,text,text,timestamptz,text),
 private.sss_ai_budget_claim_core(uuid,text,text),
 private.sss_ai_budget_record_core(uuid,text,uuid,text,text,bigint,bigint,boolean),
 private.net_eu_engine1_ai_reserve(uuid,text,text,timestamptz,text),
 private.net_eu_engine1_ai_claim(uuid,text,text),
 private.net_eu_engine1_ai_record(uuid,text,uuid,text,text,bigint,bigint,boolean)
 FROM PUBLIC,anon,authenticated,service_role;

-- New separate owner-approved trial, NOT permission to borrow the existing
-- European trial. Preserve the pristine initial G2.B2 pilot until completed.
-- The same staging-project, owner, revision, expiry and attested key checks
-- live in the original authorization function. No public grants.
CREATE FUNCTION private.company_identity_b4b_authorize(p_approval uuid,p_owner uuid,p_revision bigint,p_project text,p_binding text,p_attestation text,p_expires timestamptz,p_attested_until timestamptz)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE p private.net_eu_engine1_ai_policy%ROWTYPE;
BEGIN
 p:=private.net_eu_engine1_ai_lock();
 IF p.enabled OR NOT EXISTS(
  SELECT 1 FROM private.net_eu_engine1_ai_reservations r
  JOIN private.net_eu_engine1_ai_trials t ON t.id=r.trial_id
  WHERE t.purpose='net-eu-g2' AND r.state='reconciled' AND r.accepted
    AND r.generation_id IS NOT NULL AND r.actual_cost_usd IS NOT NULL
 ) THEN RETURN false; END IF;
 IF NOT private.net_eu_engine1_ai_authorize(p_approval,p_owner,p_revision,p_project,p_binding,p_attestation,p_expires,p_attested_until) THEN RETURN false; END IF;
 UPDATE private.net_eu_engine1_ai_trials SET purpose='company-identity-b4' WHERE id=p_approval;
 RETURN true;
END; $fn$;
REVOKE ALL ON FUNCTION private.company_identity_b4b_authorize(uuid,uuid,bigint,text,text,text,timestamptz,timestamptz)
 FROM PUBLIC,anon,authenticated,service_role;

-- Domain attribution and immutable advisory only. No duplicate money,
-- token, generation, reconciliation or budget fields: FK to shared ledger.
CREATE TABLE private.company_identity_b4b_requests (
 reservation_id uuid PRIMARY KEY REFERENCES private.net_eu_engine1_ai_reservations(id) ON DELETE RESTRICT,
 assessment_id uuid NOT NULL UNIQUE REFERENCES private.company_identity_b4_assessments(id) ON DELETE RESTRICT,
 packet jsonb NOT NULL CHECK(jsonb_typeof(packet)='object' AND octet_length(packet::text)<=1024),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE private.company_identity_b4b_advisories (
 reservation_id uuid PRIMARY KEY REFERENCES private.company_identity_b4b_requests(reservation_id) ON DELETE RESTRICT,
 advice jsonb NOT NULL CHECK(jsonb_typeof(advice)='object' AND octet_length(advice::text)<=2048),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE private.company_identity_b4b_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.company_identity_b4b_advisories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.company_identity_b4b_requests,private.company_identity_b4b_advisories FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER company_identity_b4b_requests_immutable BEFORE UPDATE OR DELETE
 ON private.company_identity_b4b_requests FOR EACH ROW EXECUTE FUNCTION private.company_identity_b4_immutable();
CREATE TRIGGER company_identity_b4b_advisories_immutable BEFORE UPDATE OR DELETE
 ON private.company_identity_b4b_advisories FOR EACH ROW EXECUTE FUNCTION private.company_identity_b4_immutable();

-- Only bounded enumerations/counts reach the model; no owner or company
-- identity, evidence ID/URL, source content or free-text note.
CREATE FUNCTION private.company_identity_b4b_packet(p_assessment jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE v_status text:=p_assessment->>'status'; v_actions jsonb; v_packet jsonb;
BEGIN
 IF p_assessment->>'contract' IS DISTINCT FROM 'company-identity-b4-v1'
 OR NOT coalesce(p_assessment->>'field' IN ('legal_name','vat_id','registration_id'),false)
 OR NOT coalesce(p_assessment->>'reliability' IN ('not_assessable','low','moderate','strong'),false)
 OR p_assessment->'ai_used' IS DISTINCT FROM 'false'::jsonb
 OR p_assessment->'applied' IS DISTINCT FROM 'false'::jsonb
 OR p_assessment->'legal_identity_verified' IS DISTINCT FROM 'false'::jsonb
 OR jsonb_typeof(p_assessment->'reasons') IS DISTINCT FROM 'array'
 OR jsonb_typeof(p_assessment->'counts') IS DISTINCT FROM 'object'
 THEN RETURN NULL; END IF;
 IF jsonb_array_length(p_assessment->'reasons') NOT BETWEEN 1 AND 10
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_assessment->'reasons') e
   WHERE jsonb_typeof(e)<>'string' OR e#>>'{}' NOT IN ('unsupported_country','no_exact_receipt',
    'source_or_ledger_blocked','too_many_sources','fresh_matches','fresh_conflicts','historical_matches',
    'historical_conflicts','unusable_observation','missing_field_evidence'))
 OR (SELECT count(DISTINCT e) FROM jsonb_array_elements(p_assessment->'reasons') e)
       <>jsonb_array_length(p_assessment->'reasons')
 OR (SELECT count(*) FROM jsonb_object_keys(p_assessment->'counts'))<>6
 OR NOT (p_assessment->'counts' ?& ARRAY['fresh_matches','fresh_conflicts','historical_matches','historical_conflicts','unusable','fresh_vies_matches'])
 OR EXISTS(SELECT 1 FROM jsonb_each(p_assessment->'counts') e
     WHERE jsonb_typeof(e.value)<>'number' OR e.value::text !~ '^([0-9]|[12][0-9]|30)$')
 THEN RETURN NULL; END IF;
 v_actions:=CASE v_status
  WHEN 'corroborated' THEN '["handoff_governed_review","refresh_independent_source"]'::jsonb
  WHEN 'conflicting_evidence' THEN '["review_contradiction","refresh_independent_source"]'::jsonb
  WHEN 'mixed' THEN '["review_contradiction","refresh_independent_source"]'::jsonb
  WHEN 'historical_only' THEN '["refresh_independent_source","request_current_evidence"]'::jsonb
  ELSE NULL END;
 IF v_actions IS NULL THEN RETURN NULL; END IF; -- blocked/insufficient never spend
 v_packet:=jsonb_build_object('field',p_assessment->'field','status',v_status,
  'reliability',p_assessment->'reliability','reasons',p_assessment->'reasons',
  'counts',p_assessment->'counts','allowed_actions',v_actions);
 IF octet_length(v_packet::text)>1024 THEN RETURN NULL; END IF;
 RETURN v_packet;
END; $fn$;

CREATE FUNCTION private.company_identity_b4b_current(p_assessment uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE a private.company_identity_b4_assessments%ROWTYPE; v jsonb;
BEGIN
 SELECT * INTO a FROM private.company_identity_b4_assessments WHERE id=p_assessment;
 IF NOT FOUND THEN RETURN NULL; END IF;
 v:=private.company_identity_b4_prepare(a.correction_id);
 IF a.snapshot_hash IS DISTINCT FROM v->>'snapshot_hash' OR a.assessment IS DISTINCT FROM v THEN RETURN NULL; END IF;
 RETURN private.company_identity_b4b_packet(v);
END; $fn$;

CREATE FUNCTION private.company_identity_b4b_reserve(p_assessment uuid,p_request uuid,p_binding text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE p private.net_eu_engine1_ai_policy%ROWTYPE; v_packet jsonb; v_hash text; v_digest text; v_permit jsonb;
BEGIN
 p:=private.net_eu_engine1_ai_lock();
 IF NOT p.enabled OR p.overrun OR NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_ai_trials
    WHERE id=p.active_trial AND purpose='company-identity-b4')
 OR EXISTS(SELECT 1 FROM private.company_identity_b4b_requests WHERE assessment_id=p_assessment)
 THEN RETURN NULL; END IF;
 v_packet:=private.company_identity_b4b_current(p_assessment);
 IF v_packet IS NULL THEN RETURN NULL; END IF;
 SELECT snapshot_hash INTO STRICT v_hash FROM private.company_identity_b4_assessments WHERE id=p_assessment;
 v_digest:=encode(sha256(convert_to('company-identity-b4:'||v_hash||':'||v_packet::text,'UTF8')),'hex');
 v_permit:=private.sss_ai_budget_reserve_core(p_request,v_digest,v_digest,clock_timestamp()+interval '4 minutes',p_binding);
 IF v_permit IS NULL THEN RETURN NULL; END IF;
 INSERT INTO private.company_identity_b4b_requests(reservation_id,assessment_id,packet)
 VALUES((v_permit->>'id')::uuid,p_assessment,v_packet);
 RETURN v_permit||jsonb_build_object('scope','company-identity-b4','maxInputTokens',1024,
  'maxOutputTokens',160,'packet',v_packet);
END; $fn$;

CREATE FUNCTION private.company_identity_b4b_claim(p_id uuid,p_digest text,p_binding text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE b private.company_identity_b4b_requests%ROWTYPE;
BEGIN
 PERFORM private.net_eu_engine1_ai_lock();
 SELECT bq.* INTO b FROM private.company_identity_b4b_requests bq
 JOIN private.net_eu_engine1_ai_reservations r ON r.id=bq.reservation_id
 JOIN private.net_eu_engine1_ai_trials t ON t.id=r.trial_id
 WHERE bq.reservation_id=p_id AND t.purpose='company-identity-b4' AND r.digest=p_digest;
 IF NOT FOUND OR b.packet IS DISTINCT FROM private.company_identity_b4b_current(b.assessment_id) THEN RETURN NULL; END IF;
 RETURN private.sss_ai_budget_claim_core(p_id,p_digest,p_binding);
END; $fn$;

CREATE FUNCTION private.company_identity_b4b_valid_advice(p_packet jsonb,p_advice jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path=''
AS $fn$
BEGIN
 IF jsonb_typeof(p_advice) IS DISTINCT FROM 'object' OR octet_length(p_advice::text)>2048 THEN RETURN false; END IF;
 IF NOT (p_advice ?& ARRAY['reason_order','next_action'])
 OR (SELECT count(*) FROM jsonb_object_keys(p_advice))<>2
 OR jsonb_typeof(p_advice->'reason_order') IS DISTINCT FROM 'array'
 OR jsonb_typeof(p_advice->'next_action') IS DISTINCT FROM 'string' THEN RETURN false; END IF;
 RETURN coalesce(
  (jsonb_array_length(p_advice->'reason_order')=jsonb_array_length(p_packet->'reasons'))
  AND ((p_advice->'reason_order') @> (p_packet->'reasons'))
  AND ((p_packet->'reasons') @> (p_advice->'reason_order'))
  AND ((p_packet->'allowed_actions') ? (p_advice->>'next_action')),false);
END; $fn$;

-- Settle accounting even when source/claim changed after dispatch. Only a
-- valid current model answer can be retained as an advisory. No raw output.
CREATE FUNCTION private.company_identity_b4b_record(p_id uuid,p_digest text,p_token uuid,p_outcome text,
 p_generation text,p_input bigint,p_output bigint,p_advice jsonb)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE b private.company_identity_b4b_requests%ROWTYPE; r private.net_eu_engine1_ai_reservations%ROWTYPE;
 v_existing jsonb; v_accepted boolean; v_ok boolean;
BEGIN
 PERFORM private.net_eu_engine1_ai_lock();
 SELECT q.* INTO b FROM private.company_identity_b4b_requests q
 JOIN private.net_eu_engine1_ai_reservations z ON z.id=q.reservation_id
 JOIN private.net_eu_engine1_ai_trials t ON t.id=z.trial_id
 WHERE q.reservation_id=p_id AND t.purpose='company-identity-b4' AND z.digest=p_digest;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO STRICT r FROM private.net_eu_engine1_ai_reservations WHERE id=p_id;
 SELECT advice INTO v_existing FROM private.company_identity_b4b_advisories WHERE reservation_id=p_id;
 IF r.receipt IS NOT NULL THEN
  -- Same accepted reply may be replayed as accounting readback only;
  -- no rewriting or new use if the current evidence has changed.
  RETURN r.claim_token IS NOT DISTINCT FROM p_token
    AND r.receipt->>'outcome' IS NOT DISTINCT FROM p_outcome
    AND r.receipt->>'generation' IS NOT DISTINCT FROM p_generation
    AND (r.receipt->>'input')::bigint IS NOT DISTINCT FROM p_input
    AND (r.receipt->>'output')::bigint IS NOT DISTINCT FROM p_output
    AND v_existing IS NOT DISTINCT FROM p_advice
    AND (p_advice IS NULL OR r.accepted);
 END IF;
 v_accepted:=coalesce(p_outcome='response_received' AND p_generation IS NOT NULL
   AND p_input BETWEEN 1 AND 1024 AND p_output BETWEEN 1 AND 160
   AND private.company_identity_b4b_valid_advice(b.packet,p_advice)
   AND b.packet IS NOT DISTINCT FROM private.company_identity_b4b_current(b.assessment_id),false);
 v_ok:=private.sss_ai_budget_record_core(p_id,p_digest,p_token,p_outcome,p_generation,p_input,p_output,v_accepted);
 IF v_accepted AND v_ok AND EXISTS(SELECT 1 FROM private.net_eu_engine1_ai_reservations WHERE id=p_id AND accepted) THEN
  INSERT INTO private.company_identity_b4b_advisories(reservation_id,advice) VALUES(p_id,p_advice);
  RETURN true;
 END IF;
 RETURN coalesce(v_ok,false) AND p_advice IS NULL;
END; $fn$;

-- An advisory is usable only after verified provider cost reconciliation and
-- another current-evidence check. No approval or write authority is returned.
CREATE FUNCTION private.company_identity_b4b_read(p_assessment uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE b record;
BEGIN
 PERFORM private.net_eu_engine1_ai_lock();
 SELECT q.packet,q.reservation_id,a.advice,r.state,r.accepted,r.actual_cost_usd
 INTO b FROM private.company_identity_b4b_requests q
 JOIN private.company_identity_b4b_advisories a ON a.reservation_id=q.reservation_id
 JOIN private.net_eu_engine1_ai_reservations r ON r.id=q.reservation_id
 WHERE q.assessment_id=p_assessment;
 IF NOT FOUND OR b.state<>'reconciled' OR NOT b.accepted OR b.actual_cost_usd IS NULL
 OR b.packet IS DISTINCT FROM private.company_identity_b4b_current(p_assessment)
 OR EXISTS(SELECT 1 FROM private.net_eu_engine1_ai_policy WHERE singleton AND overrun)
 THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('contract','company-identity-b4b-advisory-v1','assessment_id',p_assessment,
  'reservation_id',b.reservation_id,'advice',b.advice,'status',b.packet->'status',
  'reliability',b.packet->'reliability','actual_cost_usd',b.actual_cost_usd,
  'ai_used',true,'applied',false,'legal_identity_verified',false);
END; $fn$;

REVOKE ALL ON FUNCTION private.company_identity_b4b_packet(jsonb),private.company_identity_b4b_current(uuid),
 private.company_identity_b4b_reserve(uuid,uuid,text),private.company_identity_b4b_claim(uuid,text,text),
 private.company_identity_b4b_valid_advice(jsonb,jsonb),
 private.company_identity_b4b_record(uuid,text,uuid,text,text,bigint,bigint,jsonb),
 private.company_identity_b4b_read(uuid) FROM PUBLIC,anon,authenticated,service_role;
