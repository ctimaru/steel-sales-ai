-- TCI.D: dependency readback only, safe when the exact mailbox registry is absent.
-- This is not an OPS1 receipt or migration. No installation, admission, or dispatch.
WITH expected_routines(signature,expected_body_md5) AS (
  VALUES ('private.netcontact1_verify_company_mailbox(uuid,text,text)','faf0bf19600bb7f1ce48406232cc98f4'),
         ('private.netcontact1_stage_verified_company_mailbox(uuid,text)','b97482b11a15efe4cbcb8fbd040a6cb6'),
         ('private.netcontact1_auto_review_verified_company_mailboxes(integer,text,boolean)','08a2b43b31375178194afe3aeaf8eded')
), routine_checks AS (
  SELECT e.signature, p.oid IS NOT NULL AS installed,
         COALESCE(md5(p.prosrc)=e.expected_body_md5,false) AS exact_body,
         COALESCE(pg_get_userbyid(p.proowner)='postgres' AND NOT p.prosecdef
            AND NOT has_function_privilege('anon',p.oid,'execute')
            AND NOT has_function_privilege('authenticated',p.oid,'execute'),false) AS restricted
  FROM expected_routines e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
), prerequisites(name,present) AS (
  VALUES ('registry',to_regclass('private.netcontact1_verified_company_mailboxes') IS NOT NULL),
    ('revoke',to_regprocedure('private.netcontact1_revoke_company_mailbox(uuid,text,text)') IS NOT NULL),
    ('domain_match',to_regprocedure('private.netcontact1_domain_matches(text,text)') IS NOT NULL),
    ('generic_role',to_regprocedure('private.netcontact1_generic_local_part(text)') IS NOT NULL),
    ('qualified_role',to_regprocedure('private.netcontact1_qualified_role_local_part(text)') IS NOT NULL),
    ('review_actor_type',EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='network_contacts' AND column_name='privacy_review_actor_type')),
    ('governance_events',to_regclass('public.network_data_governance_events') IS NOT NULL),
    ('suppressions',to_regclass('public.buyer_rfq_email_suppressions') IS NOT NULL)
), expected_consumers(signature,expected_body_md5) AS (
  VALUES ('private.distinta2_supplier_picker_impl(uuid)','8bac3047f2bede139e6dca2f8afee3b3'),
         ('private.rfqh2_supplier_candidates_impl(uuid,text,integer)','435a0782bc521f2eb6d034823d718c71'),
         ('private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean)','bde8ea6266d03cd4dae86279924731a9')
), consumer_checks AS (
  SELECT e.signature, COALESCE(md5(p.prosrc)=e.expected_body_md5,false) AS exact_body
  FROM expected_consumers e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
), downstream AS (
  SELECT n.nspname||'.'||p.proname AS name
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname IN ('private','public','rfqh_secure') AND
  (p.prosrc LIKE '%super_ai1_e1b2_producer_eligible_at(%'
   OR p.prosrc LIKE '%super_ai1_e1b2_producer_eligible(%'
   OR p.prosrc LIKE '%super_ai1_e1b2_delivery_allowed(%')
)
SELECT jsonb_build_object(
  'prerequisites', (SELECT jsonb_object_agg(name,present ORDER BY name) FROM prerequisites),
  'prerequisites_present', (SELECT count(*) FILTER(WHERE present) FROM prerequisites),
  'prerequisites_expected',8,
  'mailbox_routines', (SELECT jsonb_object_agg(signature,jsonb_build_object('installed',installed,'exact_body',exact_body,'restricted',restricted)) FROM routine_checks),
  'mailbox_exact_restricted', (SELECT count(*) FILTER(WHERE installed AND exact_body AND restricted) FROM routine_checks),
  'index_ready', EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_index i ON i.indexrelid=c.oid WHERE n.nspname='private' AND c.relname='netcontact1_verified_company_mailboxes_source_assertion_id_idx' AND i.indisvalid AND i.indisready AND i.indrelid=to_regclass('private.netcontact1_verified_company_mailboxes')),
  'registry_restricted', EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('private.netcontact1_verified_company_mailboxes') AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres' AND NOT has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') AND NOT has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE')),
  'frozen_consumers_exact',(SELECT count(*) FILTER(WHERE exact_body) FROM consumer_checks),
  'frozen_consumers_expected',3,
  'downstream_references',(SELECT coalesce(jsonb_agg(name ORDER BY name),'[]'::jsonb) FROM downstream),
  'commercial_admission_authorized',false
) AS tci_readback;
