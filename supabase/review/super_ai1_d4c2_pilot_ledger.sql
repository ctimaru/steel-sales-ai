-- D.4.C2.A REVIEW CANDIDATE ONLY. Not a migration; never run on production.
-- Separate non-exposed schema, separate credential/consent/budget from EU G2.
-- Install only via authorized OPS1 after environment, owner and ACL verification.
BEGIN;
CREATE SCHEMA sss_super_ai1_pilot;
REVOKE ALL ON SCHEMA sss_super_ai1_pilot FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE sss_super_ai1_pilot.trials (
 id uuid PRIMARY KEY, approved_by uuid NOT NULL, organization_id uuid NOT NULL, user_id uuid NOT NULL,
 credential_binding text NOT NULL CHECK(credential_binding ~ '^[0-9a-f]{64}$'),
 packet_digest text NOT NULL CHECK(packet_digest ~ '^[0-9a-f]{64}$'),
 privacy_attestation text NOT NULL CHECK(privacy_attestation ~ '^[0-9a-f]{64}$'),
 provider_attestation text NOT NULL CHECK(provider_attestation ~ '^[0-9a-f]{64}$'),
 approved_at timestamptz NOT NULL, expires_at timestamptz NOT NULL, attested_until timestamptz NOT NULL,
 cap_microusd bigint NOT NULL CHECK(cap_microusd BETWEEN 25000 AND 5000000),
 CHECK(expires_at>approved_at AND expires_at<=approved_at+interval '7 days'),
 CHECK(attested_until>approved_at AND attested_until<=expires_at AND attested_until<=approved_at+interval '24 hours')
);
CREATE TABLE sss_super_ai1_pilot.policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), enabled boolean NOT NULL DEFAULT false,
 active_trial uuid REFERENCES sss_super_ai1_pilot.trials(id), overrun boolean NOT NULL DEFAULT false,
 CHECK(NOT enabled OR (active_trial IS NOT NULL AND NOT overrun))
);
INSERT INTO sss_super_ai1_pilot.policy(singleton) VALUES(true);
CREATE TABLE sss_super_ai1_pilot.attempts (
 id uuid PRIMARY KEY, trial_id uuid NOT NULL REFERENCES sss_super_ai1_pilot.trials(id),
 organization_id uuid NOT NULL, user_id uuid NOT NULL, digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}
 reserved_at timestamptz NOT NULL, admission_day date NOT NULL, expires_at timestamptz NOT NULL,
 reserve_microusd integer NOT NULL DEFAULT 25000 CHECK(reserve_microusd=25000),
 state text NOT NULL CHECK(state IN ('reserved','sending','not_sent','uncertain','response_received','reconciled')),
 claim_token uuid, receipt jsonb, generation_id text UNIQUE,
 input_tokens integer, output_tokens integer,
 plan_digest text CHECK(plan_digest ~ '^[0-9a-f]{64}$'), review_until timestamptz, consumed_at timestamptz,
 actual_microusd bigint CHECK(actual_microusd>=0), actual_usd numeric CHECK(actual_usd>=0),
 reconciliation_evidence text CHECK(reconciliation_evidence ~ '^[0-9a-f]{64}$'),
 UNIQUE(admission_day,digest), UNIQUE(admission_day,organization_id,user_id,packet_digest)
);
CREATE UNIQUE INDEX super_ai1_one_unresolved ON sss_super_ai1_pilot.attempts ((true))
 WHERE state IN ('reserved','sending','uncertain','response_received');
ALTER TABLE sss_super_ai1_pilot.trials ENABLE ROW LEVEL SECURITY;
ALTER TABLE sss_super_ai1_pilot.policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE sss_super_ai1_pilot.attempts ENABLE ROW LEVEL SECURITY;

-- Operator only. Attestations are a record of separately verified approvals,
-- NOT proof of environment, legal rights, key limits or actual user role.
CREATE FUNCTION sss_super_ai1_pilot.authorize_trial(
 p_project text,p_id uuid,p_owner uuid,p_org uuid,p_user uuid,p_binding text,p_packet text,
 p_privacy text,p_provider text,p_expires timestamptz,p_attested timestamptz,p_cap bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; t timestamptz;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF p_project IS DISTINCT FROM 'lwrrrphakpbjhbzljqhn' OR p.enabled OR p.overrun OR
 EXISTS(SELECT 1 FROM sss_super_ai1_pilot.attempts WHERE state IN ('reserved','sending','uncertain','response_received'))
 THEN RETURN false; END IF;
 INSERT INTO sss_super_ai1_pilot.trials VALUES(p_id,p_owner,p_org,p_user,p_binding,p_packet,p_privacy,p_provider,t,p_expires,p_attested,p_cap);
 UPDATE sss_super_ai1_pilot.policy SET active_trial=p_id,enabled=true WHERE singleton;
 RETURN true;
END $$;
CREATE FUNCTION sss_super_ai1_pilot.pause_trial()
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 UPDATE sss_super_ai1_pilot.policy SET enabled=false WHERE singleton RETURNING true;
$$;

-- Private function-only runtime candidates. No runtime grant in this file.
-- Lock the same singleton in every mutating function; all calls must commit
-- independently BEFORE an external request. READ COMMITTED; one unresolved
-- slot also enforced by a partial unique index. No public API wrappers.
CREATE FUNCTION sss_super_ai1_pilot.reserve(p_id uuid,p_org uuid,p_user uuid,p_digest text,p_packet text,p_binding text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; a sss_super_ai1_pilot.trials%ROWTYPE; t timestamptz; e timestamptz;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF NOT p.enabled OR p.overrun OR p_id IS NULL OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
 SELECT * INTO a FROM sss_super_ai1_pilot.trials WHERE id=p.active_trial;
 IF NOT FOUND OR a.organization_id IS DISTINCT FROM p_org OR a.user_id IS DISTINCT FROM p_user OR
 a.credential_binding IS DISTINCT FROM p_binding OR a.packet_digest IS DISTINCT FROM p_packet OR
 a.expires_at<=t+interval '20 seconds' OR a.attested_until<=t+interval '20 seconds' THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM sss_super_ai1_pilot.attempts WHERE state IN ('reserved','sending','uncertain','response_received') OR id=p_id OR (admission_day=t::date AND (digest=p_digest OR (organization_id=p_org AND user_id=p_user AND packet_digest=p_packet))))
 OR (SELECT count(*) FROM sss_super_ai1_pilot.attempts WHERE admission_day=t::date)>=5
 OR (SELECT coalesce(sum(actual_microusd),0) FROM sss_super_ai1_pilot.attempts WHERE trial_id=a.id)+25000>a.cap_microusd
 OR (SELECT coalesce(sum(actual_microusd),0) FROM sss_super_ai1_pilot.attempts WHERE admission_day>=date_trunc('month',t)::date)+25000>5000000
 THEN RETURN NULL; END IF;
 e:=least(t+interval '55 seconds',a.expires_at,a.attested_until,date_trunc('day',t)+interval '1 day');
 IF e<=t+interval '20 seconds' THEN RETURN NULL; END IF;
 INSERT INTO sss_super_ai1_pilot.attempts(id,trial_id,organization_id,user_id,digest,packet_digest,reserved_at,admission_day,expires_at,state)
 VALUES(p_id,a.id,p_org,p_user,p_digest,p_packet,t,t::date,e,'reserved');
 RETURN jsonb_build_object('id',p_id,'trialId',a.id,'digest',p_digest,'credentialBinding',a.credential_binding,
 'expiresAtMs',floor(extract(epoch from e)*1000)::bigint,'model','openai/gpt-5.4-mini','provider','openai',
 'reservedMicrousd',25000,'maxInputTokens',8000,'maxOutputTokens',768);
END $$;
CREATE FUNCTION sss_super_ai1_pilot.claim(p_id uuid,p_digest text,p_binding text,p_token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; t timestamptz;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF NOT p.enabled OR p.overrun OR p_token IS NULL THEN RETURN false; END IF;
 UPDATE sss_super_ai1_pilot.attempts r SET state='sending',claim_token=p_token
 FROM sss_super_ai1_pilot.trials a
 WHERE r.id=p_id AND r.digest=p_digest AND r.state='reserved' AND r.trial_id=p.active_trial
 AND r.expires_at>t AND a.id=r.trial_id AND a.credential_binding=p_binding AND a.expires_at>t AND a.attested_until>t;
 RETURN FOUND;
END $$;
CREATE FUNCTION sss_super_ai1_pilot.record_receipt(
 p_id uuid,p_digest text,p_token uuid,p_outcome text,p_generation text,p_input integer,p_output integer,p_accepted boolean,p_plan_digest text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; r sss_super_ai1_pilot.attempts%ROWTYPE; a sss_super_ai1_pilot.trials%ROWTYPE; t timestamptz; valid boolean:=false; body jsonb;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF p_outcome IS NULL OR p_outcome NOT IN ('not_sent','uncertain','response_received') OR p_accepted IS NULL
 OR (p_generation IS NOT NULL AND p_generation !~ '^[A-Za-z0-9._:-]{1,160}$')
 OR ((p_input IS NULL)<>(p_output IS NULL))
 OR (p_input IS NOT NULL AND (p_input NOT BETWEEN 0 AND 10000000 OR p_output NOT BETWEEN 0 AND 10000000))
 OR (p_outcome<>'response_received' AND (p_generation IS NOT NULL OR p_input IS NOT NULL OR p_accepted OR p_plan_digest IS NOT NULL))
 OR (p_accepted AND (p_plan_digest IS NULL OR p_plan_digest !~ '^[0-9a-f]{64}$'))
 OR (NOT p_accepted AND p_plan_digest IS NOT NULL) THEN RETURN false; END IF;
 SELECT * INTO r FROM sss_super_ai1_pilot.attempts WHERE id=p_id;
 IF NOT FOUND OR r.digest IS DISTINCT FROM p_digest OR r.claim_token IS DISTINCT FROM p_token THEN RETURN false; END IF;
 body:=jsonb_build_object('outcome',p_outcome,'generation',p_generation,'input',p_input,'output',p_output,'accepted',p_accepted,'planDigest',p_plan_digest);
 IF r.receipt IS NOT NULL THEN RETURN r.receipt=body AND (NOT p_accepted OR r.plan_digest IS NOT NULL); END IF;
 IF p_outcome='not_sent' THEN
  IF r.state<>'reserved' OR p_token IS NOT NULL THEN RETURN false; END IF;
 ELSE
  IF r.state<>'sending' OR p_token IS NULL THEN RETURN false; END IF;
 END IF;
 SELECT * INTO STRICT a FROM sss_super_ai1_pilot.trials WHERE id=r.trial_id;
 IF p_accepted AND p.enabled AND NOT p.overrun AND p.active_trial=r.trial_id AND r.expires_at>t
 AND a.expires_at>t AND a.attested_until>t AND p_generation IS NOT NULL AND p_input BETWEEN 1 AND 8000 AND p_output BETWEEN 1 AND 768
 THEN valid:=true; END IF;
 UPDATE sss_super_ai1_pilot.attempts SET state=p_outcome,receipt=body,generation_id=p_generation,input_tokens=p_input,output_tokens=p_output,
 plan_digest=CASE WHEN valid THEN p_plan_digest ELSE NULL END,
 review_until=CASE WHEN valid THEN least(t+interval '5 minutes',a.expires_at,a.attested_until) ELSE NULL END,
 actual_microusd=CASE WHEN p_outcome='not_sent' THEN 0 ELSE NULL END,
 actual_usd=CASE WHEN p_outcome='not_sent' THEN 0 ELSE NULL END WHERE id=r.id;
 RETURN NOT p_accepted OR valid;
END $$;
-- One-use review, separate from model admission; actual Auth and fresh
-- entitlement checks must also occur in trusted web code before/after this.
CREATE FUNCTION sss_super_ai1_pilot.consume_review(p_id uuid,p_org uuid,p_user uuid,p_digest text,p_binding text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; t timestamptz;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF NOT p.enabled OR p.overrun THEN RETURN false; END IF;
 UPDATE sss_super_ai1_pilot.attempts r SET consumed_at=t FROM sss_super_ai1_pilot.trials a
 WHERE r.id=p_id AND r.organization_id=p_org AND r.user_id=p_user AND r.plan_digest=p_digest AND r.consumed_at IS NULL
 AND r.state IN ('response_received','reconciled') AND r.review_until>t AND r.trial_id=p.active_trial
 AND a.id=r.trial_id AND a.credential_binding=p_binding AND a.expires_at>t AND a.attested_until>t;
 RETURN FOUND;
END $$;
-- Owner-only recovery: never treat a claimed request as unbilled.
CREATE FUNCTION sss_super_ai1_pilot.recover_expired()
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $$
DECLARE r sss_super_ai1_pilot.attempts%ROWTYPE; outcome text;
BEGIN
 PERFORM 1 FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 SELECT * INTO r FROM sss_super_ai1_pilot.attempts WHERE state IN ('reserved','sending') AND expires_at<=clock_timestamp();
 IF NOT FOUND THEN RETURN 'none'; END IF;
 outcome:=CASE WHEN r.state='reserved' THEN 'not_sent' ELSE 'uncertain' END;
 UPDATE sss_super_ai1_pilot.attempts SET state=outcome,receipt=jsonb_build_object('recovery',outcome),
 actual_microusd=CASE WHEN outcome='not_sent' THEN 0 ELSE NULL END,actual_usd=CASE WHEN outcome='not_sent' THEN 0 ELSE NULL END WHERE id=r.id;
 RETURN outcome;
END $$;
-- Owner-only. Authoritative provider generation/charge/credential evidence
-- must be verified outside this function. Never infer actual cost from tokens.
CREATE FUNCTION sss_super_ai1_pilot.reconcile(p_id uuid,p_binding text,p_generation text,p_usd numeric,p_evidence text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE r sss_super_ai1_pilot.attempts%ROWTYPE; a sss_super_ai1_pilot.trials%ROWTYPE; cost bigint;
BEGIN
 PERFORM 1 FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 IF p_generation IS NULL OR p_generation !~ '^[A-Za-z0-9._:-]{1,160}$' OR p_usd IS NULL OR p_usd<0 OR p_usd>1000000
 OR p_evidence IS NULL OR p_evidence !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 SELECT * INTO r FROM sss_super_ai1_pilot.attempts WHERE id=p_id;
 IF NOT FOUND OR r.state NOT IN ('uncertain','response_received') OR (r.generation_id IS NOT NULL AND r.generation_id IS DISTINCT FROM p_generation) THEN RETURN false; END IF;
 SELECT * INTO STRICT a FROM sss_super_ai1_pilot.trials WHERE id=r.trial_id;
 IF a.credential_binding IS DISTINCT FROM p_binding THEN RETURN false; END IF;
 cost:=ceil(p_usd*1000000)::bigint;
 UPDATE sss_super_ai1_pilot.attempts SET state='reconciled',generation_id=p_generation,actual_usd=p_usd,actual_microusd=cost,reconciliation_evidence=p_evidence WHERE id=r.id;
 IF cost>r.reserve_microusd THEN UPDATE sss_super_ai1_pilot.policy SET enabled=false,overrun=true WHERE singleton; END IF;
 RETURN true;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA sss_super_ai1_pilot FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA sss_super_ai1_pilot FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
),
 packet_digest text NOT NULL CHECK(packet_digest ~ '^[0-9a-f]{64}
 reserved_at timestamptz NOT NULL, admission_day date NOT NULL, expires_at timestamptz NOT NULL,
 reserve_microusd integer NOT NULL DEFAULT 25000 CHECK(reserve_microusd=25000),
 state text NOT NULL CHECK(state IN ('reserved','sending','not_sent','uncertain','response_received','reconciled')),
 claim_token uuid, receipt jsonb, generation_id text UNIQUE,
 input_tokens integer, output_tokens integer,
 plan_digest text CHECK(plan_digest ~ '^[0-9a-f]{64}$'), review_until timestamptz, consumed_at timestamptz,
 actual_microusd bigint CHECK(actual_microusd>=0), actual_usd numeric CHECK(actual_usd>=0),
 reconciliation_evidence text CHECK(reconciliation_evidence ~ '^[0-9a-f]{64}$'),
 UNIQUE(admission_day,digest)
);
CREATE UNIQUE INDEX super_ai1_one_unresolved ON sss_super_ai1_pilot.attempts ((true))
 WHERE state IN ('reserved','sending','uncertain','response_received');
ALTER TABLE sss_super_ai1_pilot.trials ENABLE ROW LEVEL SECURITY;
ALTER TABLE sss_super_ai1_pilot.policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE sss_super_ai1_pilot.attempts ENABLE ROW LEVEL SECURITY;

-- Operator only. Attestations are a record of separately verified approvals,
-- NOT proof of environment, legal rights, key limits or actual user role.
CREATE FUNCTION sss_super_ai1_pilot.authorize_trial(
 p_project text,p_id uuid,p_owner uuid,p_org uuid,p_user uuid,p_binding text,p_packet text,
 p_privacy text,p_provider text,p_expires timestamptz,p_attested timestamptz,p_cap bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; t timestamptz;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF p_project IS DISTINCT FROM 'lwrrrphakpbjhbzljqhn' OR p.enabled OR p.overrun OR
 EXISTS(SELECT 1 FROM sss_super_ai1_pilot.attempts WHERE state IN ('reserved','sending','uncertain','response_received'))
 THEN RETURN false; END IF;
 INSERT INTO sss_super_ai1_pilot.trials VALUES(p_id,p_owner,p_org,p_user,p_binding,p_packet,p_privacy,p_provider,t,p_expires,p_attested,p_cap);
 UPDATE sss_super_ai1_pilot.policy SET active_trial=p_id,enabled=true WHERE singleton;
 RETURN true;
END $$;
CREATE FUNCTION sss_super_ai1_pilot.pause_trial()
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 UPDATE sss_super_ai1_pilot.policy SET enabled=false WHERE singleton RETURNING true;
$$;

-- Private function-only runtime candidates. No runtime grant in this file.
-- Lock the same singleton in every mutating function; all calls must commit
-- independently BEFORE an external request. READ COMMITTED; one unresolved
-- slot also enforced by a partial unique index. No public API wrappers.
CREATE FUNCTION sss_super_ai1_pilot.reserve(p_id uuid,p_org uuid,p_user uuid,p_digest text,p_packet text,p_binding text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; a sss_super_ai1_pilot.trials%ROWTYPE; t timestamptz; e timestamptz;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF NOT p.enabled OR p.overrun OR p_id IS NULL OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
 SELECT * INTO a FROM sss_super_ai1_pilot.trials WHERE id=p.active_trial;
 IF NOT FOUND OR a.organization_id IS DISTINCT FROM p_org OR a.user_id IS DISTINCT FROM p_user OR
 a.credential_binding IS DISTINCT FROM p_binding OR a.packet_digest IS DISTINCT FROM p_packet OR
 a.expires_at<=t+interval '20 seconds' OR a.attested_until<=t+interval '20 seconds' THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM sss_super_ai1_pilot.attempts WHERE state IN ('reserved','sending','uncertain','response_received') OR id=p_id OR (admission_day=t::date AND digest=p_digest))
 OR (SELECT count(*) FROM sss_super_ai1_pilot.attempts WHERE admission_day=t::date)>=5
 OR (SELECT coalesce(sum(actual_microusd),0) FROM sss_super_ai1_pilot.attempts WHERE trial_id=a.id)+25000>a.cap_microusd
 OR (SELECT coalesce(sum(actual_microusd),0) FROM sss_super_ai1_pilot.attempts WHERE admission_day>=date_trunc('month',t)::date)+25000>5000000
 THEN RETURN NULL; END IF;
 e:=least(t+interval '55 seconds',a.expires_at,a.attested_until,date_trunc('day',t)+interval '1 day');
 IF e<=t+interval '20 seconds' THEN RETURN NULL; END IF;
 INSERT INTO sss_super_ai1_pilot.attempts(id,trial_id,organization_id,user_id,digest,reserved_at,admission_day,expires_at,state)
 VALUES(p_id,a.id,p_org,p_user,p_digest,t,t::date,e,'reserved');
 RETURN jsonb_build_object('id',p_id,'trialId',a.id,'digest',p_digest,'credentialBinding',a.credential_binding,
 'expiresAtMs',floor(extract(epoch from e)*1000)::bigint,'model','openai/gpt-5.4-mini','provider','openai',
 'reservedMicrousd',25000,'maxInputTokens',8000,'maxOutputTokens',768);
END $$;
CREATE FUNCTION sss_super_ai1_pilot.claim(p_id uuid,p_digest text,p_binding text,p_token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; t timestamptz;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF NOT p.enabled OR p.overrun OR p_token IS NULL THEN RETURN false; END IF;
 UPDATE sss_super_ai1_pilot.attempts r SET state='sending',claim_token=p_token
 FROM sss_super_ai1_pilot.trials a
 WHERE r.id=p_id AND r.digest=p_digest AND r.state='reserved' AND r.trial_id=p.active_trial
 AND r.expires_at>t AND a.id=r.trial_id AND a.credential_binding=p_binding AND a.expires_at>t AND a.attested_until>t;
 RETURN FOUND;
END $$;
CREATE FUNCTION sss_super_ai1_pilot.record_receipt(
 p_id uuid,p_digest text,p_token uuid,p_outcome text,p_generation text,p_input integer,p_output integer,p_accepted boolean,p_plan_digest text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; r sss_super_ai1_pilot.attempts%ROWTYPE; a sss_super_ai1_pilot.trials%ROWTYPE; t timestamptz; valid boolean:=false; body jsonb;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF p_outcome IS NULL OR p_outcome NOT IN ('not_sent','uncertain','response_received') OR p_accepted IS NULL
 OR (p_generation IS NOT NULL AND p_generation !~ '^[A-Za-z0-9._:-]{1,160}$')
 OR ((p_input IS NULL)<>(p_output IS NULL))
 OR (p_input IS NOT NULL AND (p_input NOT BETWEEN 0 AND 10000000 OR p_output NOT BETWEEN 0 AND 10000000))
 OR (p_outcome<>'response_received' AND (p_generation IS NOT NULL OR p_input IS NOT NULL OR p_accepted OR p_plan_digest IS NOT NULL))
 OR (p_accepted AND (p_plan_digest IS NULL OR p_plan_digest !~ '^[0-9a-f]{64}$'))
 OR (NOT p_accepted AND p_plan_digest IS NOT NULL) THEN RETURN false; END IF;
 SELECT * INTO r FROM sss_super_ai1_pilot.attempts WHERE id=p_id;
 IF NOT FOUND OR r.digest IS DISTINCT FROM p_digest OR r.claim_token IS DISTINCT FROM p_token THEN RETURN false; END IF;
 body:=jsonb_build_object('outcome',p_outcome,'generation',p_generation,'input',p_input,'output',p_output,'accepted',p_accepted,'planDigest',p_plan_digest);
 IF r.receipt IS NOT NULL THEN RETURN r.receipt=body AND (NOT p_accepted OR r.plan_digest IS NOT NULL); END IF;
 IF p_outcome='not_sent' THEN
  IF r.state<>'reserved' OR p_token IS NOT NULL THEN RETURN false; END IF;
 ELSE
  IF r.state<>'sending' OR p_token IS NULL THEN RETURN false; END IF;
 END IF;
 SELECT * INTO STRICT a FROM sss_super_ai1_pilot.trials WHERE id=r.trial_id;
 IF p_accepted AND p.enabled AND NOT p.overrun AND p.active_trial=r.trial_id AND r.expires_at>t
 AND a.expires_at>t AND a.attested_until>t AND p_generation IS NOT NULL AND p_input BETWEEN 1 AND 8000 AND p_output BETWEEN 1 AND 768
 THEN valid:=true; END IF;
 UPDATE sss_super_ai1_pilot.attempts SET state=p_outcome,receipt=body,generation_id=p_generation,input_tokens=p_input,output_tokens=p_output,
 plan_digest=CASE WHEN valid THEN p_plan_digest ELSE NULL END,
 review_until=CASE WHEN valid THEN least(t+interval '5 minutes',a.expires_at,a.attested_until) ELSE NULL END,
 actual_microusd=CASE WHEN p_outcome='not_sent' THEN 0 ELSE NULL END,
 actual_usd=CASE WHEN p_outcome='not_sent' THEN 0 ELSE NULL END WHERE id=r.id;
 RETURN NOT p_accepted OR valid;
END $$;
-- One-use review, separate from model admission; actual Auth and fresh
-- entitlement checks must also occur in trusted web code before/after this.
CREATE FUNCTION sss_super_ai1_pilot.consume_review(p_id uuid,p_org uuid,p_user uuid,p_digest text,p_binding text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; t timestamptz;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF NOT p.enabled OR p.overrun THEN RETURN false; END IF;
 UPDATE sss_super_ai1_pilot.attempts r SET consumed_at=t FROM sss_super_ai1_pilot.trials a
 WHERE r.id=p_id AND r.organization_id=p_org AND r.user_id=p_user AND r.plan_digest=p_digest AND r.consumed_at IS NULL
 AND r.state IN ('response_received','reconciled') AND r.review_until>t AND r.trial_id=p.active_trial
 AND a.id=r.trial_id AND a.credential_binding=p_binding AND a.expires_at>t AND a.attested_until>t;
 RETURN FOUND;
END $$;
-- Owner-only recovery: never treat a claimed request as unbilled.
CREATE FUNCTION sss_super_ai1_pilot.recover_expired()
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $$
DECLARE r sss_super_ai1_pilot.attempts%ROWTYPE; outcome text;
BEGIN
 PERFORM 1 FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 SELECT * INTO r FROM sss_super_ai1_pilot.attempts WHERE state IN ('reserved','sending') AND expires_at<=clock_timestamp();
 IF NOT FOUND THEN RETURN 'none'; END IF;
 outcome:=CASE WHEN r.state='reserved' THEN 'not_sent' ELSE 'uncertain' END;
 UPDATE sss_super_ai1_pilot.attempts SET state=outcome,receipt=jsonb_build_object('recovery',outcome),
 actual_microusd=CASE WHEN outcome='not_sent' THEN 0 ELSE NULL END,actual_usd=CASE WHEN outcome='not_sent' THEN 0 ELSE NULL END WHERE id=r.id;
 RETURN outcome;
END $$;
-- Owner-only. Authoritative provider generation/charge/credential evidence
-- must be verified outside this function. Never infer actual cost from tokens.
CREATE FUNCTION sss_super_ai1_pilot.reconcile(p_id uuid,p_binding text,p_generation text,p_usd numeric,p_evidence text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE r sss_super_ai1_pilot.attempts%ROWTYPE; a sss_super_ai1_pilot.trials%ROWTYPE; cost bigint;
BEGIN
 PERFORM 1 FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 IF p_generation IS NULL OR p_generation !~ '^[A-Za-z0-9._:-]{1,160}$' OR p_usd IS NULL OR p_usd<0 OR p_usd>1000000
 OR p_evidence IS NULL OR p_evidence !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 SELECT * INTO r FROM sss_super_ai1_pilot.attempts WHERE id=p_id;
 IF NOT FOUND OR r.state NOT IN ('uncertain','response_received') OR (r.generation_id IS NOT NULL AND r.generation_id IS DISTINCT FROM p_generation) THEN RETURN false; END IF;
 SELECT * INTO STRICT a FROM sss_super_ai1_pilot.trials WHERE id=r.trial_id;
 IF a.credential_binding IS DISTINCT FROM p_binding THEN RETURN false; END IF;
 cost:=ceil(p_usd*1000000)::bigint;
 UPDATE sss_super_ai1_pilot.attempts SET state='reconciled',generation_id=p_generation,actual_usd=p_usd,actual_microusd=cost,reconciliation_evidence=p_evidence WHERE id=r.id;
 IF cost>r.reserve_microusd THEN UPDATE sss_super_ai1_pilot.policy SET enabled=false,overrun=true WHERE singleton; END IF;
 RETURN true;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA sss_super_ai1_pilot FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA sss_super_ai1_pilot FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
),
 reserved_at timestamptz NOT NULL, admission_day date NOT NULL, expires_at timestamptz NOT NULL,
 reserve_microusd integer NOT NULL DEFAULT 25000 CHECK(reserve_microusd=25000),
 state text NOT NULL CHECK(state IN ('reserved','sending','not_sent','uncertain','response_received','reconciled')),
 claim_token uuid, receipt jsonb, generation_id text UNIQUE,
 input_tokens integer, output_tokens integer,
 plan_digest text CHECK(plan_digest ~ '^[0-9a-f]{64}$'), review_until timestamptz, consumed_at timestamptz,
 actual_microusd bigint CHECK(actual_microusd>=0), actual_usd numeric CHECK(actual_usd>=0),
 reconciliation_evidence text CHECK(reconciliation_evidence ~ '^[0-9a-f]{64}$'),
 UNIQUE(admission_day,digest)
);
CREATE UNIQUE INDEX super_ai1_one_unresolved ON sss_super_ai1_pilot.attempts ((true))
 WHERE state IN ('reserved','sending','uncertain','response_received');
ALTER TABLE sss_super_ai1_pilot.trials ENABLE ROW LEVEL SECURITY;
ALTER TABLE sss_super_ai1_pilot.policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE sss_super_ai1_pilot.attempts ENABLE ROW LEVEL SECURITY;

-- Operator only. Attestations are a record of separately verified approvals,
-- NOT proof of environment, legal rights, key limits or actual user role.
CREATE FUNCTION sss_super_ai1_pilot.authorize_trial(
 p_project text,p_id uuid,p_owner uuid,p_org uuid,p_user uuid,p_binding text,p_packet text,
 p_privacy text,p_provider text,p_expires timestamptz,p_attested timestamptz,p_cap bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; t timestamptz;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF p_project IS DISTINCT FROM 'lwrrrphakpbjhbzljqhn' OR p.enabled OR p.overrun OR
 EXISTS(SELECT 1 FROM sss_super_ai1_pilot.attempts WHERE state IN ('reserved','sending','uncertain','response_received'))
 THEN RETURN false; END IF;
 INSERT INTO sss_super_ai1_pilot.trials VALUES(p_id,p_owner,p_org,p_user,p_binding,p_packet,p_privacy,p_provider,t,p_expires,p_attested,p_cap);
 UPDATE sss_super_ai1_pilot.policy SET active_trial=p_id,enabled=true WHERE singleton;
 RETURN true;
END $$;
CREATE FUNCTION sss_super_ai1_pilot.pause_trial()
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 UPDATE sss_super_ai1_pilot.policy SET enabled=false WHERE singleton RETURNING true;
$$;

-- Private function-only runtime candidates. No runtime grant in this file.
-- Lock the same singleton in every mutating function; all calls must commit
-- independently BEFORE an external request. READ COMMITTED; one unresolved
-- slot also enforced by a partial unique index. No public API wrappers.
CREATE FUNCTION sss_super_ai1_pilot.reserve(p_id uuid,p_org uuid,p_user uuid,p_digest text,p_packet text,p_binding text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; a sss_super_ai1_pilot.trials%ROWTYPE; t timestamptz; e timestamptz;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF NOT p.enabled OR p.overrun OR p_id IS NULL OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
 SELECT * INTO a FROM sss_super_ai1_pilot.trials WHERE id=p.active_trial;
 IF NOT FOUND OR a.organization_id IS DISTINCT FROM p_org OR a.user_id IS DISTINCT FROM p_user OR
 a.credential_binding IS DISTINCT FROM p_binding OR a.packet_digest IS DISTINCT FROM p_packet OR
 a.expires_at<=t+interval '20 seconds' OR a.attested_until<=t+interval '20 seconds' THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM sss_super_ai1_pilot.attempts WHERE state IN ('reserved','sending','uncertain','response_received') OR id=p_id OR (admission_day=t::date AND digest=p_digest))
 OR (SELECT count(*) FROM sss_super_ai1_pilot.attempts WHERE admission_day=t::date)>=5
 OR (SELECT coalesce(sum(actual_microusd),0) FROM sss_super_ai1_pilot.attempts WHERE trial_id=a.id)+25000>a.cap_microusd
 OR (SELECT coalesce(sum(actual_microusd),0) FROM sss_super_ai1_pilot.attempts WHERE admission_day>=date_trunc('month',t)::date)+25000>5000000
 THEN RETURN NULL; END IF;
 e:=least(t+interval '55 seconds',a.expires_at,a.attested_until,date_trunc('day',t)+interval '1 day');
 IF e<=t+interval '20 seconds' THEN RETURN NULL; END IF;
 INSERT INTO sss_super_ai1_pilot.attempts(id,trial_id,organization_id,user_id,digest,reserved_at,admission_day,expires_at,state)
 VALUES(p_id,a.id,p_org,p_user,p_digest,t,t::date,e,'reserved');
 RETURN jsonb_build_object('id',p_id,'trialId',a.id,'digest',p_digest,'credentialBinding',a.credential_binding,
 'expiresAtMs',floor(extract(epoch from e)*1000)::bigint,'model','openai/gpt-5.4-mini','provider','openai',
 'reservedMicrousd',25000,'maxInputTokens',8000,'maxOutputTokens',768);
END $$;
CREATE FUNCTION sss_super_ai1_pilot.claim(p_id uuid,p_digest text,p_binding text,p_token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; t timestamptz;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF NOT p.enabled OR p.overrun OR p_token IS NULL THEN RETURN false; END IF;
 UPDATE sss_super_ai1_pilot.attempts r SET state='sending',claim_token=p_token
 FROM sss_super_ai1_pilot.trials a
 WHERE r.id=p_id AND r.digest=p_digest AND r.state='reserved' AND r.trial_id=p.active_trial
 AND r.expires_at>t AND a.id=r.trial_id AND a.credential_binding=p_binding AND a.expires_at>t AND a.attested_until>t;
 RETURN FOUND;
END $$;
CREATE FUNCTION sss_super_ai1_pilot.record_receipt(
 p_id uuid,p_digest text,p_token uuid,p_outcome text,p_generation text,p_input integer,p_output integer,p_accepted boolean,p_plan_digest text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; r sss_super_ai1_pilot.attempts%ROWTYPE; a sss_super_ai1_pilot.trials%ROWTYPE; t timestamptz; valid boolean:=false; body jsonb;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF p_outcome IS NULL OR p_outcome NOT IN ('not_sent','uncertain','response_received') OR p_accepted IS NULL
 OR (p_generation IS NOT NULL AND p_generation !~ '^[A-Za-z0-9._:-]{1,160}$')
 OR ((p_input IS NULL)<>(p_output IS NULL))
 OR (p_input IS NOT NULL AND (p_input NOT BETWEEN 0 AND 10000000 OR p_output NOT BETWEEN 0 AND 10000000))
 OR (p_outcome<>'response_received' AND (p_generation IS NOT NULL OR p_input IS NOT NULL OR p_accepted OR p_plan_digest IS NOT NULL))
 OR (p_accepted AND (p_plan_digest IS NULL OR p_plan_digest !~ '^[0-9a-f]{64}$'))
 OR (NOT p_accepted AND p_plan_digest IS NOT NULL) THEN RETURN false; END IF;
 SELECT * INTO r FROM sss_super_ai1_pilot.attempts WHERE id=p_id;
 IF NOT FOUND OR r.digest IS DISTINCT FROM p_digest OR r.claim_token IS DISTINCT FROM p_token THEN RETURN false; END IF;
 body:=jsonb_build_object('outcome',p_outcome,'generation',p_generation,'input',p_input,'output',p_output,'accepted',p_accepted,'planDigest',p_plan_digest);
 IF r.receipt IS NOT NULL THEN RETURN r.receipt=body AND (NOT p_accepted OR r.plan_digest IS NOT NULL); END IF;
 IF p_outcome='not_sent' THEN
  IF r.state<>'reserved' OR p_token IS NOT NULL THEN RETURN false; END IF;
 ELSE
  IF r.state<>'sending' OR p_token IS NULL THEN RETURN false; END IF;
 END IF;
 SELECT * INTO STRICT a FROM sss_super_ai1_pilot.trials WHERE id=r.trial_id;
 IF p_accepted AND p.enabled AND NOT p.overrun AND p.active_trial=r.trial_id AND r.expires_at>t
 AND a.expires_at>t AND a.attested_until>t AND p_generation IS NOT NULL AND p_input BETWEEN 1 AND 8000 AND p_output BETWEEN 1 AND 768
 THEN valid:=true; END IF;
 UPDATE sss_super_ai1_pilot.attempts SET state=p_outcome,receipt=body,generation_id=p_generation,input_tokens=p_input,output_tokens=p_output,
 plan_digest=CASE WHEN valid THEN p_plan_digest ELSE NULL END,
 review_until=CASE WHEN valid THEN least(t+interval '5 minutes',a.expires_at,a.attested_until) ELSE NULL END,
 actual_microusd=CASE WHEN p_outcome='not_sent' THEN 0 ELSE NULL END,
 actual_usd=CASE WHEN p_outcome='not_sent' THEN 0 ELSE NULL END WHERE id=r.id;
 RETURN NOT p_accepted OR valid;
END $$;
-- One-use review, separate from model admission; actual Auth and fresh
-- entitlement checks must also occur in trusted web code before/after this.
CREATE FUNCTION sss_super_ai1_pilot.consume_review(p_id uuid,p_org uuid,p_user uuid,p_digest text,p_binding text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE p sss_super_ai1_pilot.policy%ROWTYPE; t timestamptz;
BEGIN
 SELECT * INTO STRICT p FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 t:=clock_timestamp();
 IF NOT p.enabled OR p.overrun THEN RETURN false; END IF;
 UPDATE sss_super_ai1_pilot.attempts r SET consumed_at=t FROM sss_super_ai1_pilot.trials a
 WHERE r.id=p_id AND r.organization_id=p_org AND r.user_id=p_user AND r.plan_digest=p_digest AND r.consumed_at IS NULL
 AND r.state IN ('response_received','reconciled') AND r.review_until>t AND r.trial_id=p.active_trial
 AND a.id=r.trial_id AND a.credential_binding=p_binding AND a.expires_at>t AND a.attested_until>t;
 RETURN FOUND;
END $$;
-- Owner-only recovery: never treat a claimed request as unbilled.
CREATE FUNCTION sss_super_ai1_pilot.recover_expired()
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $$
DECLARE r sss_super_ai1_pilot.attempts%ROWTYPE; outcome text;
BEGIN
 PERFORM 1 FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 SELECT * INTO r FROM sss_super_ai1_pilot.attempts WHERE state IN ('reserved','sending') AND expires_at<=clock_timestamp();
 IF NOT FOUND THEN RETURN 'none'; END IF;
 outcome:=CASE WHEN r.state='reserved' THEN 'not_sent' ELSE 'uncertain' END;
 UPDATE sss_super_ai1_pilot.attempts SET state=outcome,receipt=jsonb_build_object('recovery',outcome),
 actual_microusd=CASE WHEN outcome='not_sent' THEN 0 ELSE NULL END,actual_usd=CASE WHEN outcome='not_sent' THEN 0 ELSE NULL END WHERE id=r.id;
 RETURN outcome;
END $$;
-- Owner-only. Authoritative provider generation/charge/credential evidence
-- must be verified outside this function. Never infer actual cost from tokens.
CREATE FUNCTION sss_super_ai1_pilot.reconcile(p_id uuid,p_binding text,p_generation text,p_usd numeric,p_evidence text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE r sss_super_ai1_pilot.attempts%ROWTYPE; a sss_super_ai1_pilot.trials%ROWTYPE; cost bigint;
BEGIN
 PERFORM 1 FROM sss_super_ai1_pilot.policy WHERE singleton FOR UPDATE;
 IF p_generation IS NULL OR p_generation !~ '^[A-Za-z0-9._:-]{1,160}$' OR p_usd IS NULL OR p_usd<0 OR p_usd>1000000
 OR p_evidence IS NULL OR p_evidence !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 SELECT * INTO r FROM sss_super_ai1_pilot.attempts WHERE id=p_id;
 IF NOT FOUND OR r.state NOT IN ('uncertain','response_received') OR (r.generation_id IS NOT NULL AND r.generation_id IS DISTINCT FROM p_generation) THEN RETURN false; END IF;
 SELECT * INTO STRICT a FROM sss_super_ai1_pilot.trials WHERE id=r.trial_id;
 IF a.credential_binding IS DISTINCT FROM p_binding THEN RETURN false; END IF;
 cost:=ceil(p_usd*1000000)::bigint;
 UPDATE sss_super_ai1_pilot.attempts SET state='reconciled',generation_id=p_generation,actual_usd=p_usd,actual_microusd=cost,reconciliation_evidence=p_evidence WHERE id=r.id;
 IF cost>r.reserve_microusd THEN UPDATE sss_super_ai1_pilot.policy SET enabled=false,overrun=true WHERE singleton; END IF;
 RETURN true;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA sss_super_ai1_pilot FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA sss_super_ai1_pilot FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
