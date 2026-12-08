-- Staging-only review candidate; do not install on production or enable LOGIN.
-- Apply after the exact D.4.C2.A ledger. OPS1 must verify environment and bytes.
BEGIN;
CREATE ROLE sss_super_ai1_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA sss_super_ai1_pilot TO sss_super_ai1_runtime;
GRANT EXECUTE ON FUNCTION sss_super_ai1_pilot.reserve(uuid,uuid,uuid,text,text,text),
 sss_super_ai1_pilot.claim(uuid,text,text,uuid),
 sss_super_ai1_pilot.record_receipt(uuid,text,uuid,text,text,integer,integer,boolean,text),
 sss_super_ai1_pilot.consume_review(uuid,uuid,uuid,text,text)
 TO sss_super_ai1_runtime;
-- Invoker metadata only. Identity guard on every actual runtime transaction.
-- Do not read business rows or change unrelated schema/role ACLs.
CREATE FUNCTION sss_super_ai1_pilot.runtime_context()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT jsonb_build_object('target','lwrrrphakpbjhbzljqhn','actor',current_user,'safe',
  current_user='sss_super_ai1_runtime' AND session_user='sss_super_ai1_runtime'
  AND current_database()='postgres' AND NOT pg_is_in_recovery()
  AND current_setting('transaction_isolation')='read committed'
  AND EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND NOT rolsuper AND NOT rolcreaterole
   AND NOT rolcreatedb AND NOT rolreplication AND NOT rolbypassrls AND NOT rolinherit)
  AND NOT EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname=current_user)
  AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
    AND c.relkind IN ('r','v','m','p','f') AND has_schema_privilege(n.oid,'USAGE')
    AND (has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      OR has_any_column_privilege(c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
  AND NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND p.prosecdef
    AND has_schema_privilege(n.oid,'USAGE') AND has_function_privilege(p.oid,'EXECUTE')
    AND p.oid NOT IN (
      'sss_super_ai1_pilot.reserve(uuid,uuid,uuid,text,text,text)'::regprocedure,
      'sss_super_ai1_pilot.claim(uuid,text,text,uuid)'::regprocedure,
      'sss_super_ai1_pilot.record_receipt(uuid,text,uuid,text,text,integer,integer,boolean,text)'::regprocedure,
      'sss_super_ai1_pilot.consume_review(uuid,uuid,uuid,text,text)'::regprocedure))
  AND NOT EXISTS(SELECT 1 FROM pg_namespace n WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
    AND has_schema_privilege(n.oid,'CREATE'))
  AND NOT has_function_privilege('sss_super_ai1_pilot.authorize_trial(text,uuid,uuid,uuid,uuid,text,text,text,text,timestamptz,timestamptz,bigint)','EXECUTE')
  AND NOT has_function_privilege('sss_super_ai1_pilot.pause_trial()','EXECUTE')
  AND NOT has_function_privilege('sss_super_ai1_pilot.recover_expired()','EXECUTE')
  AND NOT has_function_privilege('sss_super_ai1_pilot.reconcile(uuid,text,text,numeric,text)','EXECUTE')
 );
$$;
REVOKE ALL ON FUNCTION sss_super_ai1_pilot.runtime_context() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION sss_super_ai1_pilot.runtime_context() TO sss_super_ai1_runtime;
COMMIT;
