-- SUPER-AI1 V1 production preparation, NOT an OPS1 PLAN or APPLY.
-- Execute only against independently identified production connection.
-- Source-derived historical baseline; never logs function bodies, tenant rows or secrets.
BEGIN READ ONLY;
WITH wanted(kind,sig,expected) AS (
SELECT 'boundary',* FROM (VALUES
('private.super_ai1_c2_pin_guard()','null'::jsonb),
('rfqh_assisted_private.reconcile(uuid)','null'::jsonb),
('private.super_ai1_c2_order_row_guard()','null'::jsonb),
('public.super_ai1_c1_project(text,uuid)','null'::jsonb),
('private.rfqh6_prepare_reminder_impl(uuid)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"8379e3362dc32d3dbed7654373a219d1","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('private.super_ai1_c2_require_legacy(uuid)','null'::jsonb),
('public.super_ai1_c1_confirm(text,uuid,text)','null'::jsonb),
('private.distinta2_supplier_picker_impl(uuid)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"73f696892854e7c27ef5ddd24f3ba4b3","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"s","service_role":false,"authenticated":true}'::jsonb),
('private.super_ai1_c1_project_impl(text,uuid)','null'::jsonb),
('rfqh_assisted_private.require_rfq(text,uuid)','null'::jsonb),
('private.rfqh3_prepare_reminder_impl(uuid,text)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"fa3fa2ba47a4175eb19ecc2ceb04fac1","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('rfqh_secure.rfqh6_supplier_post_impl(text,text)','{"acl":[["anon","postgres","EXECUTE",false],["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":true,"body":"0f3cfea054016f8d86175975d2a9857d","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('private.rfqh3_prepare_retry_impl(uuid,text,text)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"f571801c2bd5884d0480b543fce12421","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('private.rfqh7_confirm_award_impl(uuid,text,jsonb)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"c9dc4ea1cd8fa8eac43bcfb1d862fd94","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('private.super_ai1_c1_confirm_impl(text,uuid,text)','null'::jsonb),
('private.rfqh13_decide_approval_impl(uuid,text,text)','{"acl":[["PUBLIC","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":true,"body":"9bbc11aa38ebf4b8128a7b82029edd6e","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":true,"authenticated":true}'::jsonb),
('private.rfqh7_link_commercial_order_impl(uuid,uuid)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"2f730fcefa9144a8c5efe80577db1d17","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('private.super_ai1_c2_scoped_supplier_insert_guard()','null'::jsonb),
('public.rfqh3_delivery_preflight(uuid,text,text,text)','null'::jsonb),
('public.rfqh6_delivery_preflight(uuid,uuid,text,text)','null'::jsonb),
('public.rfqh9_delivery_preflight(uuid,text,text,text)','null'::jsonb),
('rfqh_assisted_private.record_ack(uuid,uuid,text,uuid)','null'::jsonb),
('private.super_ai1_c2_po_preflight(uuid,text,text,text)','null'::jsonb),
('private.rfqh2_supplier_candidates_impl(uuid,text,integer)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"fe645f627065b4d3acef12a0f3ee76e5","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"s","service_role":false,"authenticated":true}'::jsonb),
('private.rfqh6_mark_notification_impl(uuid,text,text,text)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"79ea4b5458f86a0516881035d8f5cda8","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('private.super_ai1_c1_require_admission(uuid,text,boolean)','null'::jsonb),
('private.super_ai1_c2_rfqh3_preflight(uuid,text,text,text)','null'::jsonb),
('private.super_ai1_c2_rfqh6_preflight(uuid,uuid,text,text)','null'::jsonb),
('rfqh_assisted_private.record_observation(uuid,text,jsonb)','null'::jsonb),
('rfqh_secure.rfqh6_supplier_notification_context_impl(text)','{"acl":[["anon","postgres","EXECUTE",false],["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":true,"body":"da6b19794b532185ca9d070263fc44b6","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('private.super_ai1_c2_scoped_candidates_core(uuid,text,integer)','null'::jsonb),
('private.rfqh13_request_approval_impl(uuid,text,uuid,text,jsonb)','{"acl":[["PUBLIC","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":true,"body":"eab357552c73d9347eacb9b20fc89406","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":true,"authenticated":true}'::jsonb),
('private.rfqh3_launch_campaign_impl(uuid,timestamptz,text,jsonb)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"3319a96ccd636d3e0000eee3e1096bf8","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('private.rfqh3_mark_dispatch_result_impl(uuid,boolean,text,text)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"cfd0bfb98e5b4a29434aed279d57873e","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('private.rfqh9_mark_issue_delivery_impl(uuid,text,text,text,text)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"ad3d72004c239950b5c5764c3d010e33","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('rfqh_secure.rfqh9_supplier_decide_impl(text,text,text,date,text)','{"acl":[["anon","postgres","EXECUTE",false],["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":true,"body":"97dbe545ca9f38cec37d6d0cf4bf4a64","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('private.rfqh3_ingest_resend_event_impl(text,text,text,text,jsonb)','{"acl":[["postgres","postgres","EXECUTE",false]],"anon":false,"body":"5e00aa82f6b42ee7c553ce83e7d52fae","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":false}'::jsonb),
('private.rfqh9_prepare_issue_impl(uuid,text,text,text,timestamptz)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"015cdf650f0188fe686d79554553c106","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('public.rfqh6_supplier_delivery_preflight(text,uuid,text,text,text)','null'::jsonb),
('private.rfqh3_mark_reminder_result_impl(uuid,text,boolean,text,text)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"2de7321f556c23c16faf71f9375fda04","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('private.rfqh6_buyer_post_impl(uuid,uuid,text,text,timestamptz,jsonb)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"a30f4ecd531a77bbf3aa57dbbe14fc23","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('private.rfqh9_update_po_terms_impl(uuid,text,text,date,integer,text)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"6cb56e00316ff350cc26d292fb2d1a5e","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('rfqh_secure.rfqh3_ingest_resend_event_impl(text,text,text,text,jsonb)','{"acl":[["anon","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":true,"body":"f29b7781dd76f04d9aee0bfd64fbdfae","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":false}'::jsonb),
('rfqh_secure.super_ai1_c2_supplier_preflight(text,uuid,text,text,text)','null'::jsonb),
('public.super_ai1_c1_prepare(text,uuid,text,timestamptz,text,jsonb,jsonb)','null'::jsonb),
('private.rfqh2_add_supplier_impl(uuid,text,text,text,uuid,uuid,uuid,uuid,uuid)','{"acl":[["authenticated","postgres","EXECUTE",false],["postgres","postgres","EXECUTE",false]],"anon":false,"body":"168493878d6b9b160980c814b675dfe6","owner":"postgres","config":["search_path=\"\""],"definer":true,"volatility":"v","service_role":false,"authenticated":true}'::jsonb),
('private.super_ai1_c1_prepare_impl(text,uuid,text,timestamptz,text,jsonb,jsonb)','null'::jsonb),
('public.super_ai1_e1b2_ingest_verified_receipt(text,text,text,uuid,text,text,text,text,timestamptz,text,text)','null'::jsonb),
('rfqh_secure.super_ai1_e1b2_ingest_verified_receipt_impl(text,text,text,uuid,text,text,text,text,timestamptz,text,text)','null'::jsonb)
) AS v(sig,expected)
UNION ALL SELECT 'runtime',* FROM (VALUES
('private.netpro1b_allowed_for(uuid,text,text)','{"body":"6cb56d82f27e3164fffc4e23a96dc6b9","owner":"postgres","definer":true,"volatility":"s","config":["search_path=\"\""],"authenticated":true,"anon":false,"service_role":false}'::jsonb),
('private.netpro1b_europe_country(text)','{"body":"50683aba38557125f6b3d8dd92f60608","owner":"postgres","definer":false,"volatility":"i","config":["search_path=\"\""],"authenticated":true,"anon":false,"service_role":false}'::jsonb),
('private.netpro1b_module_role(text)','{"body":"38885f6a2f29f379f9aca6467b23733c","owner":"postgres","definer":false,"volatility":"i","config":["search_path=\"\""],"authenticated":true,"anon":false,"service_role":false}'::jsonb),
('private.office_write_denied(uuid,text)','{"body":"b1bd73878784111df6a852ae9b184cc6","owner":"postgres","definer":true,"volatility":"s","config":["search_path=\"\""],"authenticated":true,"anon":false,"service_role":true}'::jsonb),
('private.pa1_3_network_access_allowed_for(uuid)','{"body":"55a1fb7056ee7f36826fdb9b2fb4ed03","owner":"postgres","definer":true,"volatility":"s","config":["search_path=\"\""],"authenticated":true,"anon":false,"service_role":true}'::jsonb),
('private.rfqh2_best_network_contact(uuid)','{"body":"d1f644a79c396f4899cd9b81cd371a32","owner":"postgres","definer":true,"volatility":"s","config":["search_path=\"\""],"authenticated":false,"anon":false,"service_role":false}'::jsonb),
('private.rfqh3_launch_campaign_impl(uuid,timestamptz,text,jsonb)','{"body":"3319a96ccd636d3e0000eee3e1096bf8","owner":"postgres","definer":true,"volatility":"v","config":["search_path=\"\""],"authenticated":true,"anon":false,"service_role":false}'::jsonb),
('private.rfqh3_log_event(uuid,uuid,uuid,uuid,text,jsonb,uuid)','{"body":"287ce33850138bb94a49f5145849f215","owner":"postgres","definer":true,"volatility":"v","config":["search_path=\"\""],"authenticated":false,"anon":false,"service_role":false}'::jsonb),
('private.rfqh3_mark_dispatch_result_impl(uuid,boolean,text,text)','{"body":"cfd0bfb98e5b4a29434aed279d57873e","owner":"postgres","definer":true,"volatility":"v","config":["search_path=\"\""],"authenticated":true,"anon":false,"service_role":false}'::jsonb),
('public.lr5_account_lifecycle_state()','{"body":"c532788949af08c2dc32a42a4bb3f609","owner":"postgres","definer":false,"volatility":"s","config":["search_path=\"\""],"authenticated":true,"anon":false,"service_role":true}'::jsonb),
('public.lr5_current_legal_acceptance_state()','{"body":"ddc188b0d8efce1a0e4545e628c5599c","owner":"postgres","definer":false,"volatility":"s","config":["search_path=\"\""],"authenticated":true,"anon":false,"service_role":true}'::jsonb)
) AS v(sig,expected)
), catalog AS (
SELECT w.*,CASE WHEN p.oid IS NULL THEN 'null'::jsonb ELSE jsonb_build_object('body',md5(p.prosrc),'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,'volatility',p.provolatile::text,'config',p.proconfig,'acl',(SELECT coalesce(jsonb_agg(jsonb_build_array(CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable) ORDER BY CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable),'[]') FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a),'anon',has_function_privilege('anon',p.oid,'execute'),'authenticated',has_function_privilege('authenticated',p.oid,'execute'),'service_role',has_function_privilege('service_role',p.oid,'execute')) END AS actual
FROM wanted w LEFT JOIN pg_proc p ON p.oid=to_regprocedure(w.sig)
), compared AS (
SELECT *,CASE WHEN kind='runtime' AND actual<>'null'::jsonb THEN actual-'acl' ELSE actual END AS comparable FROM catalog
)
SELECT jsonb_build_object(
'contract','super-ai1-v1-production-readiness-v1','apply_authorized',false,
'read_only',current_setting('transaction_read_only')='on',
'db_identity',current_database()='postgres' AND session_user='postgres' AND NOT pg_is_in_recovery(),
'chain_versions_present',(SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version IN ('20261202124930','20261202130838','20261204100919','20261209195316','20261210153524','20261211092222')),
'chain_names_present',(SELECT count(*) FROM supabase_migrations.schema_migrations WHERE (version,name) IN (('20261202124930','agents1_c3b2_service_persistence'),('20261202130838','agents1_c3b3_service_workspace'),('20261204100919','rfqh6_assisted_delivery'),('20261209195316','super_ai1_e1b2c52_inert_ledger'),('20261210153524','super_ai1_e1b2c52_private_runtime'),('20261211092222','super_ai1_e1b2c2_protected_boundary'))),
'production_picker',(SELECT count(*) FROM supabase_migrations.schema_migrations WHERE (version,name)=('20261118093720','distinta2_supplier_picker')),
'staging_picker',(SELECT count(*) FROM supabase_migrations.schema_migrations WHERE (version,name)=('20261118091500','distinta2_supplier_picker')),
'legacy_queued',(SELECT count(*) FROM public.buyer_rfq_dispatch_messages WHERE status='queued'),
'active_dispatches',(SELECT count(*) FROM public.buyer_rfq_dispatches WHERE status IN ('queued','sending')),
'legacy_constraint',EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.buyer_rfq_dispatches') AND contype='u' AND pg_get_constraintdef(oid)='UNIQUE (supplier_id)'),
'legacy_trigger',EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=to_regclass('public.buyer_rfq_negotiation_messages') AND tgname='rfqh6_queue_notification_ledger' AND tgenabled IN ('O','A')),
'unsafe_legacy',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('buyer_rfq_negotiation_messages','buyer_rfq_dispatch_messages','buyer_rfq_negotiation_targets') AND (has_table_privilege('authenticated',c.oid,'UPDATE,DELETE') OR has_table_privilege('anon',c.oid,'UPDATE,DELETE'))),
'boundary_initial_matches',count(*) FILTER(WHERE kind='boundary' AND comparable=expected),
'runtime_prerequisite_matches',count(*) FILTER(WHERE kind='runtime' AND comparable=expected),
'differences',coalesce(jsonb_agg(jsonb_build_object('kind',kind,'signature',sig,'difference',CASE WHEN actual='null'::jsonb THEN 'missing' WHEN expected='null'::jsonb THEN 'unexpected' ELSE (SELECT string_agg(k,',' ORDER BY k) FROM jsonb_object_keys(expected) k WHERE comparable->k IS DISTINCT FROM expected->k) END) ORDER BY kind,sig) FILTER(WHERE comparable<>expected),'[]'::jsonb),
'decision','REVIEW_ONLY_NO_APPLY'
) AS readiness FROM compared;
ROLLBACK;
