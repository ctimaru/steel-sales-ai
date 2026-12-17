-- NETWORK-GEO3.C: prioritize ready first-party observations without losing
-- national geographic fairness. GEO3.A cycle and Piemonte/Lombardia dedicated
-- cycles are unchanged. No new cron, API, table or extra publication capacity.
-- Only maintenance postgres may call this restricted SECURITY DEFINER function.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM pg_proc f
  JOIN pg_namespace n ON n.oid=f.pronamespace
  WHERE n.nspname='private'
    AND f.proname='net_geo3b_official_text_cycle'
    AND pg_get_function_identity_arguments(f.oid)='p_max_per_region integer, p_dry_run boolean'
    AND position('FOR i IN 0..least(1,cardinality(v_regions)-1)' IN pg_get_functiondef(f.oid))>0
    AND position('session_user <> ''postgres''' IN pg_get_functiondef(f.oid))>0
    AND NOT has_function_privilege('authenticated',
        'private.net_geo3b_official_text_cycle(integer,boolean)','EXECUTE')
    AND NOT has_function_privilege('service_role',
        'private.net_geo3b_official_text_cycle(integer,boolean)','EXECUTE')
 )
 THEN RAISE EXCEPTION 'NETWORK-GEO3.C official locality scheduler changed; stop for review';
 END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION private.net_geo3b_official_text_cycle(
 p_max_per_region integer DEFAULT 25,
 p_dry_run boolean DEFAULT true
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $geo3b_cycle$
DECLARE
 v_regions text[];
 v_priority_region text;
 v_selected text[] := ARRAY[]::text[];
 v_hour bigint;
 v_idx integer;
 v_region text;
 v_result jsonb;
 v_rows jsonb := '[]'::jsonb;
 v_ready integer := 0;
 v_published integer := 0;
 i integer;
BEGIN
 IF session_user <> 'postgres' OR auth.uid() IS NOT NULL THEN
   RAISE EXCEPTION 'Maintenance-only first-party locality publication'
     USING ERRCODE='42501';
 END IF;
 IF p_max_per_region IS NULL OR p_max_per_region NOT BETWEEN 1 AND 25
    OR p_dry_run IS NULL THEN
   RAISE EXCEPTION 'Bounded geographic publication required'
     USING ERRCODE='22023';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM private.net_geo3b_backfill_policy
               WHERE singleton AND enabled) THEN
   RETURN jsonb_build_object('contract','net-geo3b-official-cycle-v1',
     'status','policy_disabled','ready',0,'published',0,'regions','[]'::jsonb);
 END IF;
 SELECT array_agg(p.region ORDER BY p.region) INTO v_regions
 FROM private.net_it_region_geo_auto_policy p
 WHERE p.enabled AND p.region NOT IN ('Piemonte','Lombardia')
   AND EXISTS(SELECT 1 FROM public.network_it_municipalities m
              WHERE m.is_current AND m.region_name=p.region);
 IF cardinality(v_regions) IS NULL OR cardinality(v_regions)=0 THEN
   RETURN jsonb_build_object('contract','net-geo3b-official-cycle-v1',
     'status','no_authorized_regions','ready',0,'published',0,'regions','[]'::jsonb);
 END IF;
 -- The first hourly slot publishes the oldest backlog from an eligible
 -- region. This is a priority ONLY for sourced first-party GEO3.B evidence;
 -- the delegated maintenance publisher still verifies every individual
 -- company's identity, rights, ISTAT city and source freshness.
 SELECT o.region INTO v_priority_region
 FROM private.net_it_region_official_locality_observations o
 JOIN private.net_geo3b_contact_research b
   ON b.company_id=o.company_id AND b.status='sourced'
 JOIN public.network_companies n ON n.id=o.company_id
 WHERE o.region=ANY(v_regions)
   AND o.observed_at>=now()-interval '30 days'
   AND n.publication_status='published' AND n.country_code='IT'
   AND n.archived_at IS NULL
   AND n.claimed_status='unclaimed' AND n.verification_status='unverified'
   AND NOT EXISTS (
     SELECT 1 FROM public.network_facilities f
     WHERE f.company_id=o.company_id AND f.archived_at IS NULL
   )
   AND NOT EXISTS (
     SELECT 1 FROM private.net_it_region_geo_auto_ledger ledger
     WHERE ledger.company_id=o.company_id
   )
 GROUP BY o.region
 ORDER BY count(DISTINCT o.company_id) DESC,min(o.observed_at),o.region
 LIMIT 1;

 -- Keep a second slot for round-robin fairness across every enabled
 -- non-Piemonte/non-Lombardia region, even under a constant priority backlog.
 -- Never exceed the original two regions x 25 records/hour limit.
 IF v_priority_region IS NOT NULL THEN
   v_selected:=array_append(v_selected,v_priority_region);
 END IF;
 v_hour:=floor(extract(epoch FROM now())/3600)::bigint;
 FOR i IN 0..cardinality(v_regions)-1 LOOP
   EXIT WHEN cardinality(v_selected)>=least(2,cardinality(v_regions));
   v_idx:=(mod(v_hour*2+i,cardinality(v_regions))+1)::integer;
   v_region:=v_regions[v_idx];
   IF NOT (v_region=ANY(v_selected)) THEN
     v_selected:=array_append(v_selected,v_region);
   END IF;
 END LOOP;

 FOREACH v_region IN ARRAY v_selected LOOP
   v_result:=private.net_it_region_official_text_geo_publish(
     v_region,p_max_per_region,p_dry_run
   );
   IF v_result->>'contract' IS DISTINCT FROM 'net-it-region-official-text-v1' THEN
     RAISE EXCEPTION 'Unexpected official locality publisher contract';
   END IF;
   v_rows:=v_rows||jsonb_build_array(jsonb_build_object(
     'region',v_region,'ready',coalesce((v_result->>'ready')::integer,0),
     'published',coalesce((v_result->>'published')::integer,0),
     'status',v_result->>'status'
   ));
   v_ready:=v_ready+coalesce((v_result->>'ready')::integer,0);
   v_published:=v_published+coalesce((v_result->>'published')::integer,0);
 END LOOP;
 RETURN jsonb_build_object('contract','net-geo3b-official-cycle-v1',
   'status',CASE WHEN p_dry_run THEN 'preview_only' ELSE 'completed' END,
   'ready',v_ready,'published',v_published,
   'verification_status','unverified','regions',v_rows,
   'priority_region',v_priority_region);
END
$geo3b_cycle$;
REVOKE ALL ON FUNCTION private.net_geo3b_official_text_cycle(integer,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
