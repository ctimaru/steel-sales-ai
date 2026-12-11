-- NETWORK-GEO4.C1 | Local synthetic rollback acceptance.
-- psql -v ON_ERROR_STOP=1 -f supabase/ci/candidates/network_geo4_c1_attempt_budget_test.sql
-- Requires disposable DB with current GEO3.B.1 migration applied. Never use hosted DB.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL sss.geo4_candidate_only = 'local-review';
CREATE TEMP TABLE geo4_prior_policy ON COMMIT DROP AS
 SELECT enabled,daily_claim_cap,owner_decision,updated_at
 FROM private.net_geo3b_backfill_policy WHERE singleton;
\ir network_geo4_c1_attempt_budget.sql

DO $acceptance$
DECLARE
 v_now timestamptz:=clock_timestamp();
 v_day date:=(v_now AT TIME ZONE 'Europe/Rome')::date;
 v_before integer;
 v_company uuid:=gen_random_uuid();
 v_role text;
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM private.net_geo3b_backfill_policy p JOIN geo4_prior_policy old
     ON (p.enabled,p.daily_claim_cap,p.owner_decision,p.updated_at)
        IS NOT DISTINCT FROM (old.enabled,old.daily_claim_cap,old.owner_decision,old.updated_at)
 ) THEN RAISE EXCEPTION 'Candidate changed the operating cap or authorization'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='private.net_geo4_claim_attempts'::regclass
                AND relrowsecurity) THEN RAISE EXCEPTION 'Ledger RLS missing'; END IF;
 FOREACH v_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_table_privilege(v_role,'private.net_geo4_claim_attempts','SELECT')
      OR has_table_privilege(v_role,'private.net_geo4_claim_attempts','INSERT')
      OR has_table_privilege(v_role,'private.net_geo4_claim_attempts','UPDATE')
      OR has_table_privilege(v_role,'private.net_geo4_claim_attempts','DELETE')
   THEN RAISE EXCEPTION 'Ledger privilege leaked to %',v_role; END IF;
 END LOOP;
 IF has_function_privilege('anon','public.net_geo3b_contact_claim(integer)','execute')
    OR has_function_privilege('authenticated','public.net_geo3b_contact_claim(integer)','execute')
    OR NOT has_function_privilege('service_role','public.net_geo3b_contact_claim(integer)','execute')
 THEN RAISE EXCEPTION 'Existing claim RPC ACL changed'; END IF;
 UPDATE private.net_geo3b_backfill_policy SET daily_claim_cap=1000 WHERE singleton;
 BEGIN
   UPDATE private.net_geo3b_backfill_policy SET daily_claim_cap=1001 WHERE singleton;
   RAISE EXCEPTION 'Hard cap failed';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 SELECT coalesce(sum(charged_attempts),0)::integer INTO v_before
 FROM private.net_geo4_claim_attempts WHERE claim_day=v_day;
 IF v_before>998 THEN RAISE EXCEPTION 'Expected disposable fixture with room for two attempts'; END IF;
 -- Same company, distinct lease tokens, same day: both must be charged.
 INSERT INTO private.net_geo4_claim_attempts(claim_token,company_id,claimed_at,claim_day)
 VALUES(gen_random_uuid(),v_company,v_now,v_day),
       (gen_random_uuid(),v_company,v_now,v_day);
 IF (SELECT sum(charged_attempts) FROM private.net_geo4_claim_attempts WHERE claim_day=v_day)
      <>v_before+2 THEN RAISE EXCEPTION 'Attempts were not charged independently'; END IF;
 UPDATE private.net_geo3b_backfill_policy SET enabled=true,daily_claim_cap=v_before+2
 WHERE singleton;
END
$acceptance$;

-- Exercise the existing service-only claim RPC at the exhausted cap.
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
DO $cap$
DECLARE r jsonb;
BEGIN
 r:=public.net_geo3b_contact_claim(5);
 IF r->>'status' IS DISTINCT FROM 'daily_limit_reached'
    OR r->'items' IS DISTINCT FROM '[]'::jsonb
    OR r->>'published' IS DISTINCT FROM '0'
 THEN RAISE EXCEPTION 'Daily cap did not stop the claim'; END IF;
END
$cap$;
RESET ROLE;
UPDATE private.net_geo3b_backfill_policy SET enabled=false WHERE singleton;
SET LOCAL ROLE service_role;
DO $disabled$
DECLARE r jsonb;
BEGIN
 r:=public.net_geo3b_contact_claim(5);
 IF r->>'status' IS DISTINCT FROM 'policy_disabled'
    OR r->'items' IS DISTINCT FROM '[]'::jsonb
 THEN RAISE EXCEPTION 'Kill switch no longer stops claims'; END IF;
END
$disabled$;
RESET ROLE;
ROLLBACK;
-- Further acceptance before versioning: fixture-backed real initial lease +
-- same-day expired retry, concurrent claim transactions and cutover rehearsal.
