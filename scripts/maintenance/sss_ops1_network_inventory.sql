-- OPS1.E1: fixed metadata-only statement. No mutation, business rows or secret input.
WITH versions(version) AS (VALUES ('20261202140313'),('20261202142311'),('20261203124402'),('20261204091029')),
relations(signature) AS (VALUES
 ('private.net_geo4_claim_attempts'),('private.net_de_overture_leads'),
 ('private.net_de_cycle_policy'),('private.net_de_review_jobs'),('private.net_de_review_attempts'),
 ('private.net_eu_engine1_policy'),('private.net_eu_engine1_windows'),('private.net_eu_engine1_queue')),
routines(signature,service_claim) AS (VALUES
 ('public.net_geo3b_contact_claim(integer)',true),
 ('private.net_de_overture1_reconcile(text[])',false),
 ('private.net_de_overture1_intake(jsonb,boolean)',false),
 ('private.net_de_cycle_backoff(integer)',false),
 ('private.net_de_cycle_official_url(text,text)',false),
 ('private.net_de_cycle_claim(integer)',false),
 ('private.net_de_cycle_record(text,uuid,jsonb)',false),
 ('private.net_eu_engine1_stage_window(jsonb,boolean)',false)),
migration_inventory AS (
 SELECT v.version,count(m.version) AS entries,min(m.name) AS name
 FROM versions v LEFT JOIN supabase_migrations.schema_migrations m ON m.version=v.version GROUP BY v.version
), relation_inventory AS (
 SELECT r.signature,c.oid IS NOT NULL AS present,
 COALESCE(c.relkind='r' AND pg_get_userbyid(c.relowner)='postgres' AND c.relrowsecurity
  AND NOT has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  AND NOT has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  AND NOT has_table_privilege('service_role',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),false) AS acl_ok
 FROM relations r LEFT JOIN pg_class c ON c.oid=to_regclass(r.signature)
), routine_inventory AS (
 SELECT r.signature,p.oid IS NOT NULL AS present,
 COALESCE(pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef=r.service_claim
   AND p.proconfig @> ARRAY['search_path=""']
   AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
   AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
   AND has_function_privilege('service_role',p.oid,'EXECUTE')=r.service_claim,false) AS acl_ok,
 md5(p.prosrc) AS body_md5
 FROM routines r LEFT JOIN pg_proc p ON p.oid=to_regprocedure(r.signature)
)
SELECT jsonb_build_object(
 'schema',1,'history_count',(SELECT count(*) FROM supabase_migrations.schema_migrations),
 'versions',(SELECT jsonb_object_agg(version,jsonb_build_object('entries',entries,'name',name)) FROM migration_inventory),
 'relations',(SELECT jsonb_object_agg(signature,jsonb_build_object('present',present,'acl_ok',acl_ok)) FROM relation_inventory),
 'routines',(SELECT jsonb_object_agg(signature,jsonb_build_object('present',present,'acl_ok',acl_ok,'body_md5',body_md5)) FROM routine_inventory),
 'geo_policy_constraint',(SELECT pg_get_constraintdef(oid) FROM pg_constraint
   WHERE conrelid=to_regclass('private.net_geo3b_backfill_policy')
     AND conname='net_geo3b_backfill_policy_daily_claim_cap_check')
) AS inventory;
