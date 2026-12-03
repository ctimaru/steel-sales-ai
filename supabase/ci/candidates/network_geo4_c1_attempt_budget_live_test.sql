-- Commit only to the disposable synthetic database; needed for two sessions.
\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database() <> 'geo4_ci' THEN
 RAISE EXCEPTION 'Disposable geo4_ci database required'; END IF; END $$;

-- Existing claim history before cutover: charge the lifetime attempt count
-- conservatively on today's latest lease; no invented historic timestamps.
INSERT INTO private.net_geo3b_contact_research(company_id,attempt_count,status,claimed_at)
SELECT id,2,'no_evidence',clock_timestamp()
FROM public.network_companies WHERE website_domain='geo4-fixture-4.example.test';

BEGIN;
SET LOCAL sss.geo4_candidate_only='local-review';
\ir network_geo4_c1_attempt_budget.sql
COMMIT;

DO $check$
DECLARE v_day date:=(clock_timestamp() AT TIME ZONE 'Europe/Rome')::date;
BEGIN
 IF (SELECT daily_claim_cap FROM private.net_geo3b_backfill_policy WHERE singleton)<>360
 THEN RAISE EXCEPTION 'Operating cap was changed'; END IF;
 IF (SELECT coalesce(sum(charged_attempts),0) FROM private.net_geo4_claim_attempts
     WHERE claim_day=v_day AND cutover_upper_bound)<>2
 THEN RAISE EXCEPTION 'Conservative cutover accounting incorrect'; END IF;
END
$check$;
-- Charge the first real eligible lease.
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $first$
DECLARE r jsonb;
BEGIN
 r:=public.net_geo3b_contact_claim(1);
 IF r->>'claimed' IS DISTINCT FROM '1'
    OR r->'items'->0->>'domain' IS DISTINCT FROM 'geo4-fixture-1.example.test'
    OR r->>'published' IS DISTINCT FROM '0'
 THEN RAISE EXCEPTION 'Unexpected initial claim'; END IF;
END
$first$;
RESET ROLE;

-- Age only the synthetic queue lease to exercise existing recovery rules,
-- independent of the time the test runs. Keep its actual ledger charge intact.
UPDATE private.net_geo3b_contact_research SET claimed_at=now()-interval '7 hours'
WHERE company_id=(SELECT id FROM public.network_companies WHERE website_domain='geo4-fixture-1.example.test');

SET ROLE service_role;
DO $retry$
DECLARE r jsonb;
BEGIN
 r:=public.net_geo3b_contact_claim(1);
 IF r->>'claimed' IS DISTINCT FROM '1'
    OR r->'items'->0->>'domain' IS DISTINCT FROM 'geo4-fixture-1.example.test'
 THEN RAISE EXCEPTION 'Expected recovery of the expired synthetic lease'; END IF;
END
$retry$;
RESET ROLE;
DO $check$
BEGIN
 IF (SELECT attempt_count FROM private.net_geo3b_contact_research
     WHERE company_id=(SELECT id FROM public.network_companies WHERE website_domain='geo4-fixture-1.example.test'))<>2
 THEN RAISE EXCEPTION 'Retry did not advance attempt_count'; END IF;
 IF (SELECT count(*) FROM private.net_geo4_claim_attempts
     WHERE company_id=(SELECT id FROM public.network_companies WHERE website_domain='geo4-fixture-1.example.test')
       AND NOT cutover_upper_bound)<>2
 THEN RAISE EXCEPTION 'Retry did not retain both unique lease charges'; END IF;
END
$check$;

-- Set exactly one remaining charge, then let two independent transactions
-- race for it. At least two eligible fresh companies remain in the fixture.
UPDATE private.net_geo3b_backfill_policy SET daily_claim_cap=5 WHERE singleton;
