-- Candidate only. Depends on the canonical NET-IT-SEED1 owner-policy foundation.
-- No data migration. Existing activation/revocation and worker API are unchanged.
CREATE FUNCTION private.net_it_seed1_renew_policy_impl(
 p_expected_expires_at timestamptz,
 p_expected_daily_crawl_cap integer,
 p_attested boolean,
 p_note text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $policy$
DECLARE
 v_actor uuid := auth.uid();
 v_policy private.net_it_seed1_policy%rowtype;
 v_now timestamptz;
BEGIN
 IF v_actor IS NULL OR private.is_platform_superadmin() IS DISTINCT FROM true
   OR private.has_platform_permission('platform.settings.manage') IS DISTINCT FROM true
   OR private.has_platform_permission('discovery.run') IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'Only a real Platform Owner can renew continuous site discovery'
    USING ERRCODE='42501';
 END IF;
 IF p_attested IS DISTINCT FROM true
    OR p_expected_expires_at IS NULL OR NOT isfinite(p_expected_expires_at)
    OR p_expected_daily_crawl_cap IS NULL OR p_expected_daily_crawl_cap NOT BETWEEN 1 AND 5000
    OR length(btrim(coalesce(p_note,''))) NOT BETWEEN 80 AND 2000 THEN
  RAISE EXCEPTION 'Explicit attestation, policy snapshot and meaningful note are required'
    USING ERRCODE='22023';
 END IF;
 SELECT * INTO v_policy FROM private.net_it_seed1_policy WHERE singleton FOR UPDATE;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'SEED1 authorization changed, expired, or cannot be extended'
    USING ERRCODE='P0001';
 END IF;
 v_now := clock_timestamp();
 IF v_policy.enabled IS DISTINCT FROM true OR v_policy.authorized_by IS NULL
    OR v_policy.expires_at IS DISTINCT FROM p_expected_expires_at
    OR v_policy.daily_crawl_cap IS DISTINCT FROM p_expected_daily_crawl_cap
    OR v_policy.expires_at <= v_now
    OR v_policy.expires_at >= v_now + interval '2160 hours' THEN
  RAISE EXCEPTION 'SEED1 authorization changed, expired, or cannot be extended'
    USING ERRCODE='P0001';
 END IF;
 UPDATE private.net_it_seed1_policy
 SET authorized_by=v_actor, authorized_at=v_now,
     expires_at=v_now + interval '2160 hours', owner_note=btrim(p_note), updated_at=v_now
 WHERE singleton RETURNING * INTO v_policy;
 INSERT INTO private.net_it_seed1_events(event_kind,actor_user_id,details)
 VALUES('owner_grant',v_actor,jsonb_build_object('enabled',true,'daily_crawl_cap',v_policy.daily_crawl_cap,
   'expires_at',v_policy.expires_at,'publication_authorized',false));
 RETURN jsonb_build_object('contract','net-it-seed1-policy-v1','enabled',true,
   'expires_at',v_policy.expires_at,'daily_crawl_cap',v_policy.daily_crawl_cap,'publication_authorized',false);
END
$policy$;

CREATE FUNCTION public.net_it_seed1_renew_policy(
 p_expected_expires_at timestamptz,
 p_expected_daily_crawl_cap integer,
 p_attested boolean,
 p_note text
) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO ''
AS $policy$
 SELECT private.net_it_seed1_renew_policy_impl(p_expected_expires_at,p_expected_daily_crawl_cap,p_attested,p_note);
$policy$;
REVOKE ALL ON FUNCTION private.net_it_seed1_renew_policy_impl(timestamptz,integer,boolean,text)
 FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.net_it_seed1_renew_policy(timestamptz,integer,boolean,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.net_it_seed1_renew_policy_impl(timestamptz,integer,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.net_it_seed1_renew_policy(timestamptz,integer,boolean,text) TO authenticated;
