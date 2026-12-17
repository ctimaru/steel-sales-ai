-- G2.B1: private, disabled pilot ledger. No public spend/activation RPC.
-- Monetary admission uses conservative whole micro-USD; actual provider
-- receipts are kept as exact decimal USD. Never infer a cost from tokens.
CREATE TABLE private.net_eu_engine1_ai_trials (
 id uuid PRIMARY KEY,
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 project_ref text NOT NULL CHECK(project_ref='lwrrrphakpbjhbzljqhn'),
 model text NOT NULL DEFAULT 'openai/gpt-5.4-mini' CHECK(model='openai/gpt-5.4-mini'),
 provider text NOT NULL DEFAULT 'openai' CHECK(provider='openai'),
 credential_binding text NOT NULL CHECK(credential_binding ~ '^[0-9a-f]{64}$'),
 attestation_sha text NOT NULL CHECK(attestation_sha ~ '^[0-9a-f]{64}$'),
 approved_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 attested_until timestamptz NOT NULL,
 daily_attempt_cap integer NOT NULL DEFAULT 5 CHECK(daily_attempt_cap=5),
 monthly_microusd bigint NOT NULL DEFAULT 5000000 CHECK(monthly_microusd=5000000),
 trial_microusd bigint NOT NULL DEFAULT 5000000 CHECK(trial_microusd=5000000),
 CHECK(expires_at>approved_at AND expires_at<=approved_at+interval '7 days'),
 CHECK(attested_until>approved_at AND attested_until<=least(expires_at,approved_at+interval '24 hours'))
);
CREATE TABLE private.net_eu_engine1_ai_policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 active_trial uuid REFERENCES private.net_eu_engine1_ai_trials(id),
 revision bigint NOT NULL DEFAULT 0 CHECK(revision>=0),
 overrun boolean NOT NULL DEFAULT false,
 CHECK(NOT enabled OR (active_trial IS NOT NULL AND NOT overrun))
);
INSERT INTO private.net_eu_engine1_ai_policy DEFAULT VALUES;
CREATE TABLE private.net_eu_engine1_ai_policy_events (
 revision bigint PRIMARY KEY CHECK(revision>0),
 trial_id uuid NOT NULL REFERENCES private.net_eu_engine1_ai_trials(id),
 event text NOT NULL CHECK(event IN ('authorize','pause','overrun')),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE private.net_eu_engine1_ai_reservations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL UNIQUE,
 trial_id uuid NOT NULL REFERENCES private.net_eu_engine1_ai_trials(id),
 digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
 semantic_digest text NOT NULL CHECK(semantic_digest ~ '^[0-9a-f]{64}$'),
 reserved_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 utc_day date NOT NULL,
 utc_month date NOT NULL,
 reserved_microusd bigint NOT NULL DEFAULT 25000 CHECK(reserved_microusd=25000),
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','sending','not_sent','uncertain','response_received','reconciled')),
 claim_token uuid UNIQUE,
 claimed_at timestamptz,
 receipt_at timestamptz,
 receipt jsonb CHECK(receipt IS NULL OR (jsonb_typeof(receipt)='object' AND pg_column_size(receipt)<=1500)),
 generation_id text UNIQUE CHECK(generation_id IS NULL OR generation_id ~ '^[A-Za-z0-9._:-]{1,160}$'),
 input_tokens bigint CHECK(input_tokens IS NULL OR input_tokens BETWEEN 0 AND 10000000),
 output_tokens bigint CHECK(output_tokens IS NULL OR output_tokens BETWEEN 0 AND 10000000),
 accepted boolean NOT NULL DEFAULT false,
 actual_cost_usd numeric CHECK(actual_cost_usd IS NULL OR (actual_cost_usd BETWEEN 0 AND 100000 AND scale(actual_cost_usd)<=18)),
 charged_microusd bigint GENERATED ALWAYS AS (ceil(actual_cost_usd*1000000)::bigint) STORED,
 reconciliation_sha text CHECK(reconciliation_sha IS NULL OR reconciliation_sha ~ '^[0-9a-f]{64}$'),
 reconciled_at timestamptz,
 UNIQUE(utc_day,semantic_digest),
 CHECK(utc_day=(reserved_at AT TIME ZONE 'UTC')::date),
 CHECK(utc_month=date_trunc('month',reserved_at AT TIME ZONE 'UTC')::date),
 CHECK(expires_at>reserved_at AND expires_at<=reserved_at+interval '60 seconds'),
 CHECK((claim_token IS NULL)=(claimed_at IS NULL)),
 CHECK((state IN ('reserved','not_sent'))=(claim_token IS NULL)),
 CHECK((state IN ('not_sent','uncertain','response_received','reconciled'))=(receipt_at IS NOT NULL)),
 CHECK((receipt_at IS NULL)=(receipt IS NULL)),
 CHECK((input_tokens IS NULL)=(output_tokens IS NULL)),
 CHECK((state='reconciled')=(actual_cost_usd IS NOT NULL)),
 CHECK((actual_cost_usd IS NULL)=(reconciliation_sha IS NULL)),
 CHECK((actual_cost_usd IS NULL)=(reconciled_at IS NULL)),
 CHECK(state<>'reconciled' OR generation_id IS NOT NULL),
 CHECK(NOT accepted OR (state IN ('response_received','reconciled') AND generation_id IS NOT NULL AND input_tokens IS NOT NULL AND output_tokens IS NOT NULL AND input_tokens BETWEEN 1 AND 20000 AND output_tokens BETWEEN 1 AND 768))
);
-- A second defense in depth against overlapping or unresolved spend, across
-- day/month/trial boundaries. A crash after claim can never free the slot.
CREATE UNIQUE INDEX net_eu_engine1_ai_one_unresolved
 ON private.net_eu_engine1_ai_reservations ((true))
 WHERE state IN ('reserved','sending','uncertain','response_received');
CREATE INDEX net_eu_engine1_ai_month ON private.net_eu_engine1_ai_reservations(utc_month);
CREATE INDEX net_eu_engine1_ai_trial ON private.net_eu_engine1_ai_reservations(trial_id);
ALTER TABLE private.net_eu_engine1_ai_trials ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_ai_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_ai_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_ai_policy_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_eu_engine1_ai_trials,private.net_eu_engine1_ai_policy,private.net_eu_engine1_ai_reservations,private.net_eu_engine1_ai_policy_events FROM PUBLIC,anon,authenticated,service_role;

-- Every write takes the singleton lock first and uses READ COMMITTED. No
-- function grants to app/service roles. Maintenance attestation is a trust
-- boundary, not a way for SQL to identify the hosted project or a key.
CREATE FUNCTION private.net_eu_engine1_ai_lock()
RETURNS private.net_eu_engine1_ai_policy LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $$
DECLARE p private.net_eu_engine1_ai_policy%ROWTYPE;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'AI ledger requires read committed' USING ERRCODE='25001'; END IF;
 SELECT * INTO STRICT p FROM private.net_eu_engine1_ai_policy WHERE singleton FOR UPDATE;
 RETURN p;
END; $$;

CREATE FUNCTION private.net_eu_engine1_ai_authorize(p_approval uuid,p_owner uuid,p_revision bigint,p_project text,p_binding text,p_attestation text,p_expires timestamptz,p_attested_until timestamptz)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC'
AS $$
DECLARE p private.net_eu_engine1_ai_policy%ROWTYPE; t timestamptz; old_expiry timestamptz;
BEGIN
 p:=private.net_eu_engine1_ai_lock(); t:=clock_timestamp();
 IF p.revision IS DISTINCT FROM p_revision OR p.overrun OR p_approval IS NULL OR p_owner IS NULL
  OR p_project IS DISTINCT FROM 'lwrrrphakpbjhbzljqhn'
  OR coalesce(p_binding ~ '^[0-9a-f]{64}$',false)=false
  OR coalesce(p_attestation ~ '^[0-9a-f]{64}$',false)=false
  OR p_expires IS NULL OR p_expires<=t OR p_expires>t+interval '7 days'
  OR p_attested_until IS NULL OR p_attested_until<=t OR p_attested_until>least(p_expires,t+interval '24 hours')
  OR EXISTS(SELECT 1 FROM private.net_eu_engine1_ai_trials WHERE id=p_approval)
  OR EXISTS(SELECT 1 FROM private.net_eu_engine1_ai_reservations WHERE state IN ('reserved','sending','uncertain','response_received'))
 THEN RETURN false; END IF;
 IF p.enabled THEN
  SELECT expires_at INTO old_expiry FROM private.net_eu_engine1_ai_trials WHERE id=p.active_trial;
  IF old_expiry IS NULL OR old_expiry>t THEN RETURN false; END IF;
 END IF;
 PERFORM 1 FROM public.platform_user_roles WHERE user_id=p_owner AND role='platform_superadmin' AND status='active' FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO private.net_eu_engine1_ai_trials(id,owner_id,project_ref,credential_binding,attestation_sha,approved_at,expires_at,attested_until)
 VALUES(p_approval,p_owner,p_project,p_binding,p_attestation,t,p_expires,p_attested_until);
 UPDATE private.net_eu_engine1_ai_policy SET enabled=true,active_trial=p_approval,revision=revision+1 WHERE singleton;
 INSERT INTO private.net_eu_engine1_ai_policy_events(revision,trial_id,event) VALUES(p.revision+1,p_approval,'authorize');
 RETURN true;
END; $$;

CREATE FUNCTION private.net_eu_engine1_ai_pause(p_revision bigint)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $$
DECLARE p private.net_eu_engine1_ai_policy%ROWTYPE;
BEGIN
 p:=private.net_eu_engine1_ai_lock();
 IF p.revision IS DISTINCT FROM p_revision THEN RETURN false; END IF;
 IF p.enabled THEN
  UPDATE private.net_eu_engine1_ai_policy SET enabled=false,revision=revision+1 WHERE singleton;
  INSERT INTO private.net_eu_engine1_ai_policy_events(revision,trial_id,event) VALUES(p.revision+1,p.active_trial,'pause');
 END IF;
 RETURN true;
END; $$;

CREATE FUNCTION private.net_eu_engine1_ai_reserve(p_request uuid,p_digest text,p_semantic text,p_valid_until timestamptz,p_binding text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC'
AS $$
DECLARE p private.net_eu_engine1_ai_policy%ROWTYPE; a private.net_eu_engine1_ai_trials%ROWTYPE;
 t timestamptz; d date; m date; until_at timestamptz; rid uuid; used_day bigint; used_month numeric; used_trial numeric;
BEGIN
 p:=private.net_eu_engine1_ai_lock(); t:=clock_timestamp();
 IF NOT p.enabled OR p.overrun OR p_request IS NULL
  OR NOT coalesce(p_digest ~ '^[0-9a-f]{64}$',false) OR NOT coalesce(p_semantic ~ '^[0-9a-f]{64}$',false)
  OR p_valid_until IS NULL OR p_valid_until<=t OR p_valid_until>t+interval '5 minutes'
 THEN RETURN NULL; END IF;
 SELECT * INTO a FROM private.net_eu_engine1_ai_trials WHERE id=p.active_trial;
 IF NOT FOUND OR a.expires_at<=t OR a.attested_until<=t OR a.credential_binding IS DISTINCT FROM p_binding THEN RETURN NULL; END IF;
 PERFORM 1 FROM public.platform_user_roles WHERE user_id=a.owner_id AND role='platform_superadmin' AND status='active' FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 d:=(t AT TIME ZONE 'UTC')::date; m:=date_trunc('month',t AT TIME ZONE 'UTC')::date;
 until_at:=least(t+interval '55 seconds',p_valid_until,a.expires_at,a.attested_until,(d+1)::timestamp AT TIME ZONE 'UTC');
 -- Leave time for the bounded request; no midnight dispatch.
 IF until_at<t+interval '20 seconds'
  OR EXISTS(SELECT 1 FROM private.net_eu_engine1_ai_reservations WHERE request_id=p_request OR (utc_day=d AND semantic_digest=p_semantic))
  OR EXISTS(SELECT 1 FROM private.net_eu_engine1_ai_reservations WHERE state IN ('reserved','sending','uncertain','response_received'))
 THEN RETURN NULL; END IF;
 SELECT count(*) INTO used_day FROM private.net_eu_engine1_ai_reservations WHERE utc_day=d;
 SELECT coalesce(sum(CASE state WHEN 'not_sent' THEN 0 WHEN 'reconciled' THEN charged_microusd ELSE reserved_microusd END),0)
 INTO used_month FROM private.net_eu_engine1_ai_reservations WHERE utc_month=m;
 SELECT coalesce(sum(CASE state WHEN 'not_sent' THEN 0 WHEN 'reconciled' THEN charged_microusd ELSE reserved_microusd END),0)
 INTO used_trial FROM private.net_eu_engine1_ai_reservations WHERE trial_id=a.id;
 IF used_day>=a.daily_attempt_cap OR used_month+25000>a.monthly_microusd OR used_trial+25000>a.trial_microusd THEN RETURN NULL; END IF;
 INSERT INTO private.net_eu_engine1_ai_reservations(request_id,trial_id,digest,semantic_digest,reserved_at,expires_at,utc_day,utc_month)
 VALUES(p_request,a.id,p_digest,p_semantic,t,until_at,d,m) RETURNING id INTO rid;
 RETURN jsonb_build_object('id',rid,'scope','net-eu-g2','digest',p_digest,'model',a.model,'provider',a.provider,
  'expiresAt',until_at,'reservedMicrousd',25000,'maxInputTokens',20000,'maxOutputTokens',768);
END; $$;

CREATE FUNCTION private.net_eu_engine1_ai_claim(p_id uuid,p_digest text,p_binding text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC'
AS $$
DECLARE p private.net_eu_engine1_ai_policy%ROWTYPE; a private.net_eu_engine1_ai_trials%ROWTYPE;
 r private.net_eu_engine1_ai_reservations%ROWTYPE; t timestamptz; token uuid;
BEGIN
 p:=private.net_eu_engine1_ai_lock(); t:=clock_timestamp();
 IF NOT p.enabled OR p.overrun THEN RETURN NULL; END IF;
 SELECT * INTO r FROM private.net_eu_engine1_ai_reservations WHERE id=p_id;
 IF NOT FOUND OR r.state<>'reserved' OR r.digest IS DISTINCT FROM p_digest OR r.trial_id IS DISTINCT FROM p.active_trial OR r.expires_at<t+interval '16 seconds' THEN RETURN NULL; END IF;
 SELECT * INTO a FROM private.net_eu_engine1_ai_trials WHERE id=r.trial_id;
 IF NOT FOUND OR a.credential_binding IS DISTINCT FROM p_binding OR a.expires_at<=t OR a.attested_until<=t THEN RETURN NULL; END IF;
 PERFORM 1 FROM public.platform_user_roles WHERE user_id=a.owner_id AND role='platform_superadmin' AND status='active' FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 token:=gen_random_uuid();
 UPDATE private.net_eu_engine1_ai_reservations SET state='sending',claim_token=token,claimed_at=t WHERE id=r.id;
 RETURN token;
END; $$;

-- Record exactly one settlement. not_sent is only legal before a claim.
-- Invalid or late results still retain an accounting record. Returning false
-- for a rejected accepted-result must not roll back the recorded receipt.
CREATE FUNCTION private.net_eu_engine1_ai_record(p_id uuid,p_digest text,p_token uuid,p_outcome text,p_generation text,p_input bigint,p_output bigint,p_accepted boolean)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC'
AS $$
DECLARE p private.net_eu_engine1_ai_policy%ROWTYPE; r private.net_eu_engine1_ai_reservations%ROWTYPE;
 a private.net_eu_engine1_ai_trials%ROWTYPE; t timestamptz; body jsonb; valid boolean:=false;
BEGIN
 p:=private.net_eu_engine1_ai_lock(); t:=clock_timestamp();
 IF p_outcome IS NULL OR p_outcome NOT IN ('not_sent','uncertain','response_received') OR p_accepted IS NULL
  OR (p_generation IS NOT NULL AND p_generation !~ '^[A-Za-z0-9._:-]{1,160}$')
  OR ((p_input IS NULL)<>(p_output IS NULL))
  OR (p_input IS NOT NULL AND (p_input NOT BETWEEN 0 AND 10000000 OR p_output NOT BETWEEN 0 AND 10000000))
  OR (p_outcome<>'response_received' AND (p_generation IS NOT NULL OR p_input IS NOT NULL OR p_accepted))
 THEN RETURN false; END IF;
 SELECT * INTO r FROM private.net_eu_engine1_ai_reservations WHERE id=p_id;
 IF NOT FOUND OR r.digest IS DISTINCT FROM p_digest OR r.claim_token IS DISTINCT FROM p_token THEN RETURN false; END IF;
 body:=jsonb_build_object('outcome',p_outcome,'generation',p_generation,'input',p_input,'output',p_output,'accepted',p_accepted);
 IF r.receipt IS NOT NULL THEN
  RETURN r.receipt=body AND (NOT p_accepted OR r.accepted);
 END IF;
 IF p_outcome='not_sent' THEN
  IF r.state<>'reserved' OR p_token IS NOT NULL THEN RETURN false; END IF;
 ELSE
  IF r.state<>'sending' OR p_token IS NULL THEN RETURN false; END IF;
 END IF;
 IF p_accepted AND p.enabled AND NOT p.overrun AND p.active_trial=r.trial_id AND r.expires_at>t
  AND p_generation IS NOT NULL AND p_input BETWEEN 1 AND 20000 AND p_output BETWEEN 1 AND 768 THEN
  SELECT * INTO a FROM private.net_eu_engine1_ai_trials WHERE id=r.trial_id;
  IF FOUND AND a.expires_at>t AND a.attested_until>t THEN
   PERFORM 1 FROM public.platform_user_roles WHERE user_id=a.owner_id AND role='platform_superadmin' AND status='active' FOR SHARE;
   valid:=FOUND;
  END IF;
 END IF;
 UPDATE private.net_eu_engine1_ai_reservations SET state=p_outcome,receipt_at=t,receipt=body,
  generation_id=p_generation,input_tokens=p_input,output_tokens=p_output,accepted=valid WHERE id=r.id;
 RETURN NOT p_accepted OR valid;
END; $$;

-- Expired pre-claim slots can be closed safely. Claimed slots become
-- uncertain, never not_sent, even after expiry or crash.
CREATE FUNCTION private.net_eu_engine1_ai_recover()
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC'
AS $$
DECLARE p private.net_eu_engine1_ai_policy%ROWTYPE; r private.net_eu_engine1_ai_reservations%ROWTYPE; t timestamptz; outcome text;
BEGIN
 p:=private.net_eu_engine1_ai_lock(); t:=clock_timestamp();
 SELECT * INTO r FROM private.net_eu_engine1_ai_reservations WHERE state IN ('reserved','sending') AND expires_at<=t;
 IF NOT FOUND THEN RETURN 'none'; END IF;
 outcome:=CASE r.state WHEN 'reserved' THEN 'not_sent' ELSE 'uncertain' END;
 UPDATE private.net_eu_engine1_ai_reservations SET state=outcome,receipt_at=t,receipt=jsonb_build_object('outcome',outcome,'generation',NULL,'input',NULL,'output',NULL,'accepted',false) WHERE id=r.id;
 RETURN outcome;
END; $$;

-- Only trusted maintenance after checking authoritative provider generation,
-- exact dedicated credential attribution and actual USD charge. A hash binds
-- the external evidence; it does not itself prove billing. No estimated or
-- automatically assumed zero cost, no refund of a missing generation.
CREATE FUNCTION private.net_eu_engine1_ai_reconcile(p_id uuid,p_generation text,p_binding text,p_cost_usd numeric,p_evidence_sha text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC'
AS $$
DECLARE p private.net_eu_engine1_ai_policy%ROWTYPE; r private.net_eu_engine1_ai_reservations%ROWTYPE; a private.net_eu_engine1_ai_trials%ROWTYPE;
BEGIN
 p:=private.net_eu_engine1_ai_lock();
 IF NOT coalesce(p_generation ~ '^[A-Za-z0-9._:-]{1,160}$',false) OR NOT coalesce(p_evidence_sha ~ '^[0-9a-f]{64}$',false)
  OR p_cost_usd IS NULL OR NOT (p_cost_usd BETWEEN 0 AND 100000) OR scale(p_cost_usd)>18 THEN RETURN false; END IF;
 SELECT * INTO r FROM private.net_eu_engine1_ai_reservations WHERE id=p_id;
 IF NOT FOUND OR r.state NOT IN ('uncertain','response_received','reconciled') OR (r.generation_id IS NOT NULL AND r.generation_id IS DISTINCT FROM p_generation) THEN RETURN false; END IF;
 SELECT * INTO a FROM private.net_eu_engine1_ai_trials WHERE id=r.trial_id;
 IF NOT FOUND OR a.credential_binding IS DISTINCT FROM p_binding THEN RETURN false; END IF;
 IF r.state='reconciled' THEN RETURN r.actual_cost_usd=p_cost_usd AND r.reconciliation_sha=p_evidence_sha; END IF;
 UPDATE private.net_eu_engine1_ai_reservations SET state='reconciled',generation_id=p_generation,
  actual_cost_usd=p_cost_usd,reconciliation_sha=p_evidence_sha,reconciled_at=clock_timestamp() WHERE id=r.id;
 -- Even a larger-than-reserved charge must be recorded truthfully. Latch
 -- admission off instead of hiding it or silently raising the budget.
 IF ceil(p_cost_usd*1000000)>r.reserved_microusd THEN
  UPDATE private.net_eu_engine1_ai_policy SET enabled=false,overrun=true,revision=revision+1 WHERE singleton;
  INSERT INTO private.net_eu_engine1_ai_policy_events(revision,trial_id,event) VALUES(p.revision+1,r.trial_id,'overrun');
 END IF;
 RETURN true;
END; $$;

REVOKE ALL ON FUNCTION private.net_eu_engine1_ai_lock(),
 private.net_eu_engine1_ai_authorize(uuid,uuid,bigint,text,text,text,timestamptz,timestamptz),
 private.net_eu_engine1_ai_pause(bigint),private.net_eu_engine1_ai_reserve(uuid,text,text,timestamptz,text),
 private.net_eu_engine1_ai_claim(uuid,text,text),private.net_eu_engine1_ai_record(uuid,text,uuid,text,text,bigint,bigint,boolean),
 private.net_eu_engine1_ai_recover(),private.net_eu_engine1_ai_reconcile(uuid,text,text,numeric,text)
 FROM PUBLIC,anon,authenticated,service_role;

-- Aggregate only, independent of other F1/F2/F3 RPCs. No credential binding,
-- generation/request IDs, hashes, raw receipts or mutation capability.
CREATE FUNCTION private.net_eu_engine1_owner_ai_budget()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET timezone='UTC'
AS $$
DECLARE t timestamptz:=statement_timestamp(); d date:=(t AT TIME ZONE 'UTC')::date; m date:=date_trunc('month',t AT TIME ZONE 'UTC')::date;
 p private.net_eu_engine1_ai_policy%ROWTYPE; a private.net_eu_engine1_ai_trials%ROWTYPE;
 day_count bigint; month_confirmed numeric; month_reserved numeric; trial_booked numeric; held_count bigint; pending numeric; active_owner boolean:=false; v_state text;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT coalesce(private.is_platform_superadmin(),false) THEN
  RAISE EXCEPTION 'AI budget: owner required' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT p FROM private.net_eu_engine1_ai_policy WHERE singleton;
 SELECT * INTO a FROM private.net_eu_engine1_ai_trials WHERE id=p.active_trial;
 IF FOUND THEN SELECT EXISTS(SELECT 1 FROM public.platform_user_roles WHERE user_id=a.owner_id AND role='platform_superadmin' AND status='active') INTO active_owner; END IF;
 SELECT count(*) INTO day_count FROM private.net_eu_engine1_ai_reservations WHERE utc_day=d;
 SELECT coalesce(sum(charged_microusd) FILTER(WHERE state='reconciled'),0),
  coalesce(sum(reserved_microusd) FILTER(WHERE state IN ('reserved','sending','uncertain','response_received')),0)
 INTO month_confirmed,month_reserved FROM private.net_eu_engine1_ai_reservations WHERE utc_month=m;
 SELECT coalesce(sum(CASE state WHEN 'not_sent' THEN 0 WHEN 'reconciled' THEN charged_microusd ELSE reserved_microusd END),0)
 INTO trial_booked FROM private.net_eu_engine1_ai_reservations WHERE trial_id=p.active_trial;
 SELECT count(*),coalesce(sum(reserved_microusd),0) INTO held_count,pending FROM private.net_eu_engine1_ai_reservations WHERE state IN ('reserved','sending','uncertain','response_received');
 v_state:=CASE WHEN p.overrun THEN 'overrun' WHEN held_count>0 THEN 'held'
  WHEN p.active_trial IS NULL THEN 'unconfigured' WHEN NOT p.enabled THEN 'paused'
  WHEN NOT active_owner THEN 'revoked' WHEN a.expires_at<=t OR a.attested_until<=t THEN 'expired'
  WHEN day_count>=5 OR month_confirmed+month_reserved+25000>5000000 OR trial_booked+25000>5000000 THEN 'exhausted'
  ELSE 'authorized' END;
 RETURN jsonb_build_object('contract','net-eu-owner-ai-budget-v1','observed_at',t,'state',v_state,'enabled',p.enabled,
  'daily_attempts',day_count,'daily_cap',CASE WHEN p.active_trial IS NULL THEN 0 ELSE 5 END,
  'monthly_cap_microusd',CASE WHEN p.active_trial IS NULL THEN 0 ELSE 5000000 END,
  'trial_cap_microusd',CASE WHEN p.active_trial IS NULL THEN 0 ELSE 5000000 END,
  'month_confirmed_microusd',month_confirmed,'month_reserved_microusd',month_reserved,'trial_booked_microusd',trial_booked,
  'unresolved',held_count,'unresolved_microusd',pending,'expires_at',a.expires_at,'attested_until',a.attested_until,
  'reservation_microusd',25000,'actual_cost_basis','provider_reconciled_rounded_up_micro_usd');
END; $$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_owner_ai_budget() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.net_eu_engine1_owner_ai_budget() TO authenticated;
CREATE FUNCTION public.net_eu_engine1_owner_ai_budget()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT private.net_eu_engine1_owner_ai_budget() $$;
REVOKE ALL ON FUNCTION public.net_eu_engine1_owner_ai_budget() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.net_eu_engine1_owner_ai_budget() TO authenticated;
