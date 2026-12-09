-- Staging-only selective recovery inventory, NOT an OPS1 APPLY or receipt.
-- Identity/target, exact manifest, locks, freshness, and authorization must
-- be verified by the registered OPS1 runner before an operational command.
-- Source: supabase/migrations/20261118091500_distinta2_supplier_picker.sql
-- Git blob ae3d59f347bb1e0fc612a98cd468501dcdabd5e8 on main.
-- Production already has historical version 20261118093720: do not replay.
begin read only;
with expected(signature,body_md5,definer) as (values
 ('private.distinta2_line_family_keys(uuid)','e6bb6aa3a8fd6dabbb9930517089184e',true),
 ('private.distinta2_supplier_picker_impl(uuid)','73f696892854e7c27ef5ddd24f3ba4b3',true),
 ('public.distinta2_supplier_picker(uuid)','2d23319b9351417db51617407da5e615',false),
 ('private.distinta2_remove_supplier_impl(uuid,uuid)','b27d996aebf095175b15bfca8ee55314',true),
 ('public.distinta2_remove_supplier(uuid,uuid)','44c9c2705893d1c663cdd25f269dbfeb',false)
), routines as (
 select e.signature,p.oid is not null as present,
  coalesce(md5(p.prosrc)=e.body_md5 and p.prosecdef=e.definer
    and has_function_privilege('authenticated',p.oid,'execute')
    and not has_function_privilege('anon',p.oid,'execute'),false) as verified
 from expected e left join pg_proc p on p.oid=to_regprocedure(e.signature)
), deps as (
 select x.relation,to_regclass(x.relation) is not null as present
 from unnest(array['public.buyer_rfq_campaigns','public.buyer_rfq_suppliers','public.buyer_rfq_dispatches',
 'public.buyer_rfq_quotes','public.buyer_rfq_events','public.buyer_distinta_lines','public.network_saved_companies',
 'public.network_companies','public.network_company_products','public.network_product_families',
 'public.network_company_role_assignments','public.network_company_roles','public.contacts','public.companies']) x(relation)
), funcs as (
 select x.signature,to_regprocedure(x.signature) is not null as present
 from unnest(array['private.rfqh2_best_network_contact(uuid)','private.rfqh2_linked_supplier_organization(uuid,uuid)',
 'private.pa1_3_network_access_allowed_for(uuid)','private.rfqh2_supplier_candidates_impl(uuid,text,integer)',
 'private.rfqh2_add_supplier_impl(uuid,text,text,text,uuid,uuid,uuid,uuid,uuid)']) x(signature)
), ledger as (
 select version,name from supabase_migrations.schema_migrations
 where version in ('20261118091500','20261118093720') or name='distinta2_supplier_picker'
), facts as (
 select (select count(*) from routines where present) as present,
        (select count(*) from routines where verified) as verified,
        (select count(*) from deps where not present)+(select count(*) from funcs where not present) as missing_dependencies,
        (select count(*) from ledger) as ledger_matches,
        (select count(*) from ledger where version='20261118091500' and name='distinta2_supplier_picker') as canonical_ledger,
        (select count(*) from public.buyer_rfq_dispatches where status='queued') as queued
)
select jsonb_build_object(
 'contract','e1b2c3-distinta2-recovery-inventory-v1',
 'read_only',current_setting('transaction_read_only')='on',
 'state',case when present=0 and ledger_matches=0 and missing_dependencies=0 and queued=0 then 'candidate_for_separate_staging_plan'
              when present=5 and verified=5 and ledger_matches=1 and canonical_ledger=1 then 'canonical_objects_and_ledger_verified'
              else 'hold_for_reconciliation' end,
 'present_routines',present,'verified_routines',verified,'missing_dependencies',missing_dependencies,
 'queued_attempts',queued,'matching_ledger',(select coalesce(jsonb_agg(to_jsonb(l)),'[]'::jsonb) from ledger l),
 'missing_relations',(select coalesce(jsonb_agg(relation),'[]'::jsonb) from deps where not present),
 'missing_functions',(select coalesce(jsonb_agg(signature),'[]'::jsonb) from funcs where not present),
 'routine_checks',(select jsonb_agg(to_jsonb(r) order by signature) from routines r),
 'apply_authorized',false
) as recovery_inventory from facts;
rollback;
