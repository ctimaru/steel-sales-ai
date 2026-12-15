DO $$
BEGIN
 IF has_function_privilege('anon','public.net_it_auto2_cloud_recovery_manifest()','EXECUTE')
    OR has_function_privilege('authenticated','public.net_it_auto2_cloud_recovery_manifest()','EXECUTE')
    OR has_function_privilege('authenticated','private.net_it_auto2_cloud_recovery_manifest()','EXECUTE')
    OR NOT has_function_privilege('service_role','public.net_it_auto2_cloud_recovery_manifest()','EXECUTE')
 THEN RAISE EXCEPTION 'incorrect RPC grants'; END IF;
END $$;
BEGIN READ ONLY;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$
DECLARE v jsonb := public.net_it_auto2_cloud_recovery_manifest();
BEGIN
 IF v->>'status' IS DISTINCT FROM 'ready' OR jsonb_array_length(v->'items')<>12
    OR v->'items'->0->>'id' IS DISTINCT FROM '00000000-0000-4000-8000-000000000001'
    OR EXISTS(SELECT 1 FROM jsonb_array_elements(v->'items') x
      WHERE x->>'domain' IN ('fixture18.example','fixture17.example','fixture16.example','fixture15.example')
        OR x->>'vat' IS NOT NULL)
 THEN RAISE EXCEPTION 'incorrect bounded manifest'; END IF;
END $$;
SET LOCAL request.jwt.claims = '{"role":"authenticated"}';
DO $$
BEGIN
 PERFORM public.net_it_auto2_cloud_recovery_manifest();
 RAISE EXCEPTION 'wrong JWT accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
ROLLBACK;
UPDATE private.net_it_seed1_domains SET status='staged' WHERE domain='fixture1.example';
BEGIN READ ONLY;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$ BEGIN
 IF public.net_it_auto2_cloud_recovery_manifest()->>'status' IS DISTINCT FROM 'ordinary_queue_busy'
 THEN RAISE EXCEPTION 'ordinary queue bypassed'; END IF;
END $$;
ROLLBACK;
UPDATE private.net_it_seed1_domains SET status='candidate' WHERE domain='fixture1.example';
UPDATE private.net_it_seed1_policy SET daily_crawl_cap=11;
BEGIN READ ONLY;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$ BEGIN
 IF public.net_it_auto2_cloud_recovery_manifest()->>'status' IS DISTINCT FROM 'capacity_unavailable'
 THEN RAISE EXCEPTION 'capacity bypassed'; END IF;
END $$;
ROLLBACK;
UPDATE private.net_it_seed1_policy SET expires_at=now()-interval '1 second';
BEGIN READ ONLY;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$ BEGIN
 IF public.net_it_auto2_cloud_recovery_manifest()->>'status' IS DISTINCT FROM 'policy_disabled'
 THEN RAISE EXCEPTION 'expired policy bypassed'; END IF;
END $$;
ROLLBACK;
SELECT 'cloud reader fixture passed: read-only, bounded, grants, holds, expiry' AS result;

-- Match the observed staging shape without fabricating historical attempts.
DROP TABLE private.net_it_mass11g_recovery_attempts;
BEGIN READ ONLY;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
DO $$ BEGIN
 IF public.net_it_auto2_cloud_recovery_manifest()->>'status' IS DISTINCT FROM 'history_unavailable'
 THEN RAISE EXCEPTION 'missing historical exclusions bypassed'; END IF;
END $$;
ROLLBACK;
SELECT 'missing historical ledger correctly held' AS result;
