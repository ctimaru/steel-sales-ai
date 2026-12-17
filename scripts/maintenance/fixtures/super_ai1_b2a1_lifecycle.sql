-- Fixture-only definitions for structural inventory: not actual hosted Auth.
CREATE FUNCTION public.lr5_account_lifecycle_state() RETURNS jsonb LANGUAGE sql STABLE SET search_path TO '' AS $$ SELECT '{"authenticated":true,"access_suspended":false}'::jsonb $$;
CREATE FUNCTION public.lr5_current_legal_acceptance_state() RETURNS jsonb LANGUAGE sql STABLE SET search_path TO '' AS $$ SELECT '{"authenticated":true,"accepted":true}'::jsonb $$;
REVOKE ALL ON FUNCTION public.lr5_account_lifecycle_state(),public.lr5_current_legal_acceptance_state() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.lr5_account_lifecycle_state(),public.lr5_current_legal_acceptance_state() TO authenticated;
