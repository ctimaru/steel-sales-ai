REVOKE ALL ON FUNCTION private.net_it_seed1_stage_impl(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA private TO service_role;
GRANT EXECUTE ON FUNCTION private.net_it_seed1_stage_impl(uuid,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.net_it_autofeed_stage(p_source_id uuid,p_items jsonb)
 RETURNS jsonb LANGUAGE plpgsql SET search_path TO '' AS $function$
DECLARE v_result jsonb;
BEGIN
 IF current_user <> 'service_role' THEN
  RAISE EXCEPTION 'Backend service role required' USING ERRCODE='42501';
 END IF;
 v_result := private.net_it_seed1_stage_impl(p_source_id,p_items);
 IF v_result->>'contract' IS DISTINCT FROM 'net-it-autofeed-stage-v1' THEN
  RAISE EXCEPTION 'Authorized autofeed source required' USING ERRCODE='42501';
 END IF;
 RETURN v_result;
END;
$function$;
REVOKE ALL ON FUNCTION public.net_it_autofeed_stage(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.net_it_autofeed_stage(uuid,jsonb) TO service_role;
