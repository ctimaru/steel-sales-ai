-- E.1.B.2.C.2 OPS1 preflight, catalog/aggregate metadata only.
-- Review input, NOT an install manifest, NOT an APPLY authorization.
-- Run only against separately verified target; this file does not establish
-- the target identity. Do not repair migration history from this output.
begin read only;
with expected(name,signature,body_md5) as (values
 ('grouped picker','private.distinta2_supplier_picker_impl(uuid)','73f696892854e7c27ef5ddd24f3ba4b3'),
 ('grouped picker wrapper','public.distinta2_supplier_picker(uuid)','2d23319b9351417db51617407da5e615'),
 ('line families','private.distinta2_line_family_keys(uuid)','e6bb6aa3a8fd6dabbb9930517089184e'),
 ('search','private.rfqh2_supplier_candidates_impl(uuid,text,integer)','fe645f627065b4d3acef12a0f3ee76e5'),
 ('add','private.rfqh2_add_supplier_impl(uuid,text,text,text,uuid,uuid,uuid,uuid,uuid)','168493878d6b9b160980c814b675dfe6'),
 ('launch','private.rfqh3_launch_campaign_impl(uuid,timestamptz,text,jsonb)','3319a96ccd636d3e0000eee3e1096bf8'),
 ('retry','private.rfqh3_prepare_retry_impl(uuid,text,text)','f571801c2bd5884d0480b543fce12421'),
 ('reminder','private.rfqh3_prepare_reminder_impl(uuid,text)','fa3fa2ba47a4175eb19ecc2ceb04fac1'),
 ('mark result','private.rfqh3_mark_dispatch_result_impl(uuid,boolean,text,text)','cfd0bfb98e5b4a29434aed279d57873e'),
 ('mark reminder','private.rfqh3_mark_reminder_result_impl(uuid,text,boolean,text,text)','2de7321f556c23c16faf71f9375fda04'),
 ('territory','private.netpro1b_allowed_for(uuid,text,text)','6cb56d82f27e3164fffc4e23a96dc6b9'),
 ('region','private.netpro1b_europe_country(text)','50683aba38557125f6b3d8dd92f60608'),
 ('role','private.netpro1b_module_role(text)','38885f6a2f29f379f9aca6467b23733c'),
 ('contact resolver','private.rfqh2_best_network_contact(uuid)','d1f644a79c396f4899cd9b81cd371a32'),
 ('legacy Network','private.pa1_3_network_access_allowed_for(uuid)','55a1fb7056ee7f36826fdb9b2fb4ed03')
), checks as (
 select e.name,e.signature,e.body_md5,p.oid is not null as present,
  coalesce(md5(p.prosrc)=e.body_md5,false) as body_matches,
  coalesce(has_function_privilege('authenticated',p.oid,'execute'),false) as authenticated_execute,
  coalesce(has_function_privilege('anon',p.oid,'execute'),false) as anon_execute,
  p.prosecdef as security_definer
 from expected e left join pg_proc p on p.oid=to_regprocedure(e.signature)
)
select jsonb_build_object(
 'contract','super-ai1-e1b2c2-inventory-v1',
 'read_only',current_setting('transaction_read_only')='on',
 'ledger_count',(select count(*) from supabase_migrations.schema_migrations),
 'matching_migrations',(select coalesce(jsonb_agg(jsonb_build_object('version',version,'name',name) order by version),'[]'::jsonb)
   from supabase_migrations.schema_migrations where name in
    ('distinta2_supplier_picker','rfqh2_supplier_selection_identity_resolution','rfqh2_candidate_canonical_dedupe',
     'rfqh3_governed_dispatch_engine','rfqh3_capability_schema_hardening','rfqh3_reminder_message_ledger','rfqh6_assisted_delivery')),
 'routine_checks',(select jsonb_agg(to_jsonb(c) order by name) from checks c),
 'missing_routines',(select count(*) from checks where not present),
 'body_drift',(select count(*) from checks where present and not body_matches),
 'existing_candidate_objects',jsonb_build_object(
   'claim',to_regclass('private.super_ai1_e1b2_delivery_claims') is not null,
   'confirmation',to_regclass('private.super_ai1_e1b2_confirmations') is not null,
   'receipts',to_regclass('private.super_ai1_e1b2_result_receipts') is not null,
   'assisted_confirmation',to_regclass('rfqh_assisted_private.confirmations') is not null),
 'legacy_entrypoints',jsonb_build_object(
   'launch_auth',coalesce(has_function_privilege('authenticated',to_regprocedure('public.rfqh3_launch_campaign(uuid,timestamptz,text,jsonb)'),'execute'),false),
   'result_auth',coalesce(has_function_privilege('authenticated',to_regprocedure('public.rfqh3_mark_dispatch_result(uuid,boolean,text,text)'),'execute'),false),
   'reminder_result_auth',coalesce(has_function_privilege('authenticated',to_regprocedure('public.rfqh3_mark_reminder_result(uuid,text,boolean,text,text)'),'execute'),false)),
 'pending_drafts',(select count(*) from public.buyer_rfq_campaigns where status in ('draft','ready')),
 'queued_attempts',(select count(*) from public.buyer_rfq_dispatches where status='queued'),
 'queued_messages',(select count(*) from public.buyer_rfq_dispatch_messages where status='queued'),
 'release_authorized',false
) as preflight;
rollback;
