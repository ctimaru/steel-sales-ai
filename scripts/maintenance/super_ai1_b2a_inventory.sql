-- Metadata-only readiness probe; NOT a migration or an APPLY authorization.
with routines(signature) as (values
  ('public.lr5_account_lifecycle_state()'),
  ('public.lr5_current_legal_acceptance_state()'),
  ('public.netpro1b_access_state(uuid)'),
  ('public.netpro1b_scoped_directory(uuid,text,text,text,integer,integer)'),
  ('public.netproducers2_directory(uuid,text,text,text[],text[],text[],text,boolean,boolean,text,integer,integer)'),
  ('public.netproducers1_technical_claims(uuid,uuid[])'),
  ('public.net_eu_tubifici1_d5d_technical_claims(uuid,text,uuid[])'),
  ('public.netproducers1_catalog_index(uuid,uuid[])')
), stores(name) as (values
  ('private.network_producer_catalog_links'),
  ('private.network_producer_technical_claims'),
  ('private.network_producer_auto1_sources'),
  ('private.network_producer_auto1_candidates'),
  ('private.network_producer_auto1_product_pages'),
  ('private.network_producer_structured_facts'),
  ('private.network_producer_pdf_size_rows'),
  ('private.net_eu_tubifici1_manufacturing_proofs'),
  ('private.net_eu_tubifici1_publication_ledger'),
  ('private.net_eu_tubifici1_d5_operator_sources')
), bases(name) as (values
  ('public.organizations'),('public.organization_memberships'),
  ('public.organization_product_entitlement_events'),
  ('public.network_companies'),('public.network_facilities'),
  ('public.network_company_role_assignments'),('public.network_company_roles'),
  ('public.network_company_products'),('public.network_product_families'),
  ('public.network_data_assertions')
), checks as (
  select 'rpc' as kind,r.signature as name,
    case when p.oid is null then 'missing'
      when p.provolatile <> 's' or p.prosecdef
        or not has_function_privilege('authenticated',p.oid,'execute')
        or has_function_privilege('anon',p.oid,'execute') then 'drift'
      else 'present' end as state
  from routines r left join pg_proc p on p.oid=to_regprocedure(r.signature)
  union all
  select 'private_store',s.name,
    case when c.oid is null then 'missing'
      when c.relkind not in ('r','p') or not c.relrowsecurity
        or exists (select 1 from unnest(array['anon','authenticated']) a(role_name)
          cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) b(privilege)
          where has_table_privilege(a.role_name,c.oid,b.privilege)) then 'drift'
      else 'present' end
  from stores s left join pg_class c on c.oid=to_regclass(s.name)
  union all
  select 'base_table',b.name,case when c.oid is null then 'missing'
      when c.relkind not in ('r','p') or not c.relrowsecurity then 'drift'
      else 'present' end
  from bases b left join pg_class c on c.oid=to_regclass(b.name)
)
select 'super-ai1-b2a-inventory-v1' as contract,
       count(*)::int as checked,
       count(*) filter (where state='present')::int as present,
       count(*) filter (where state='missing')::int as missing,
       count(*) filter (where state='drift')::int as drift,
       bool_and(state='present') as structurally_ready,
       coalesce(jsonb_agg(jsonb_build_object('kind',kind,'name',name,'state',state)
          order by kind,name) filter (where state<>'present'),'[]'::jsonb) as blockers
from checks;
