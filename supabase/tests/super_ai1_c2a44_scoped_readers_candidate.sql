-- A4.4 review only: restore the previously qualified scoped read decision and
-- adaptive optimization on the exact current canonical reader bodies.
-- No replacement of the 25 installed core routines, no new caller grants.
DO $reader_gate$ BEGIN
  if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres' or to_regclass('private.super_ai1_c1_admissions') is null or to_regprocedure('private.super_ai1_c2_scoped_candidates_core(uuid,text,integer)') is not null then raise exception 'A44_READER_TARGET' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.distinta2_supplier_picker_impl(uuid)') and md5(p.prosrc)='73f696892854e7c27ef5ddd24f3ba4b3' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=true and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not true or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.distinta2_supplier_picker_impl(uuid)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh2_supplier_candidates_impl(uuid,text,integer)') and md5(p.prosrc)='fe645f627065b4d3acef12a0f3ee76e5' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=true and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not true or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.rfqh2_supplier_candidates_impl(uuid,text,integer)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.netpro1b_allowed_for(uuid,text,text)') and md5(p.prosrc)='6cb56d82f27e3164fffc4e23a96dc6b9' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=true and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not true or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.netpro1b_allowed_for(uuid,text,text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.netpro1b_europe_country(text)') and md5(p.prosrc)='50683aba38557125f6b3d8dd92f60608' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='i' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=true and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not true or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.netpro1b_europe_country(text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.netpro1b_module_role(text)') and md5(p.prosrc)='38885f6a2f29f379f9aca6467b23733c' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='i' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=true and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not true or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.netpro1b_module_role(text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh2_best_network_contact(uuid)') and md5(p.prosrc)='d1f644a79c396f4899cd9b81cd371a32' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=false and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not false or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.rfqh2_best_network_contact(uuid)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.super_ai1_e1b2_owner_scope(uuid)') and md5(p.prosrc)='de8f09419b1148ac346470cbff2e40ab' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=false and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not false or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.super_ai1_e1b2_owner_scope(uuid)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.super_ai1_e1b2_owner_scope_at(uuid,boolean)') and md5(p.prosrc)='5d2184cf8990e8eae0a717c16017182e' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=false and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not false or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.super_ai1_e1b2_owner_scope_at(uuid,boolean)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.super_ai1_e1b2_producer_eligible(uuid,uuid,uuid,text)') and md5(p.prosrc)='5f28bbefe857a61f17445f77a8644b74' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=false and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not false or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.super_ai1_e1b2_producer_eligible(uuid,uuid,uuid,text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean)') and md5(p.prosrc)='bde8ea6266d03cd4dae86279924731a9' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=false and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not false or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean)' using errcode='55000'; end if;
END $reader_gate$;

create function private.super_ai1_c2_scoped_candidates_core(
  p_rfq_id uuid,
  p_query text default null,
  p_limit integer default 30
)
returns jsonb
language plpgsql
stable
security invoker
set search_path=''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_rfq public.buyer_rfq_campaigns%rowtype;
  v_query text := nullif(btrim(coalesce(p_query,'')),'');
  v_limit integer := greatest(1,least(coalesce(p_limit,30),60));
  v_network_allowed boolean := false;
  v_scoped_allowed boolean := false;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required' using errcode='42501';
  end if;

  select *
  into v_rfq
  from public.buyer_rfq_campaigns r
  where r.id=p_rfq_id
    and r.owner_user_id=v_user_id;

  if not found then
    raise exception 'RFQ not found or not owned by caller' using errcode='42501';
  end if;

  v_network_allowed :=
    private.pa1_3_network_access_allowed_for(v_rfq.organization_id);
  v_scoped_allowed := not coalesce(v_network_allowed,false)
    and private.super_ai1_e1b2_owner_scope(p_rfq_id) is not null
    and private.netpro1b_allowed_for(v_rfq.organization_id,'producers','IT');

  with recent as (
    select
      s.identity_key,
      'recent'::text as source,
      s.supplier_name as company_name,
      null::text as contact_name,
      s.supplier_email_normalized as email,
      null::text as country_code,
      s.delivery_channel,
      s.supplier_company_id,
      s.supplier_contact_id,
      s.supplier_network_company_id,
      s.supplier_network_contact_id,
      s.supplier_organization_id,
      10 as priority,
      max(s.created_at) as last_used_at
    from public.buyer_rfq_suppliers s
    join public.buyer_rfq_campaigns r on r.id=s.rfq_id
    where r.organization_id=v_rfq.organization_id
      and r.owner_user_id=v_user_id
      and s.rfq_id<>p_rfq_id
      and (v_network_allowed or not (s.supplier_network_company_id is not null or s.supplier_network_contact_id is not null or s.identity_source in ('network_company','network_contact') or s.identity_key like 'network_company:%')
        or (v_scoped_allowed and s.supplier_network_company_id is not null and s.supplier_network_contact_id is not null and s.supplier_email_normalized is not null and s.supplier_organization_id is null and s.supplier_company_id is null and s.supplier_contact_id is null and s.delivery_channel='email' and s.identity_source='network_contact' and s.identity_key='network_company:'||s.supplier_network_company_id::text and private.super_ai1_e1b2_producer_eligible(p_rfq_id,s.supplier_network_company_id,s.supplier_network_contact_id,s.supplier_email_normalized)))
      and (
        v_query is null
        or coalesce(s.supplier_name,'') ilike '%'||v_query||'%'
        or coalesce(s.supplier_email_normalized,'') ilike '%'||lower(v_query)||'%'
      )
    group by
      s.identity_key,s.supplier_name,s.supplier_email_normalized,
      s.delivery_channel,s.supplier_company_id,s.supplier_contact_id,
      s.supplier_network_company_id,s.supplier_network_contact_id,
      s.supplier_organization_id
  ),
  private_contacts as (
    select
      case
        when linked.organization_id is not null
          then 'organization:'||linked.organization_id::text
        when matched.network_company_id is not null
          then 'network_company:'||matched.network_company_id::text
        when c.id is not null
          then 'private_company:'||c.id::text
        else 'email:'||coalesce(ct.email_normalized,lower(btrim(ct.email)))
      end as identity_key,
      'private_contact'::text as source,
      coalesce(c.name,ct.full_name) as company_name,
      ct.full_name as contact_name,
      coalesce(ct.email_normalized,lower(btrim(ct.email))) as email,
      c.country as country_code,
      case when linked.organization_id is not null then 'both' else 'email' end as delivery_channel,
      c.id as supplier_company_id,
      ct.id as supplier_contact_id,
      matched.network_company_id as supplier_network_company_id,
      null::uuid as supplier_network_contact_id,
      linked.organization_id as supplier_organization_id,
      20 as priority,
      ct.created_at as last_used_at
    from public.contacts ct
    left join public.companies c
      on c.id=ct.company_id
     and c.organization_id=ct.organization_id
    left join lateral (
      select case
        when c.id is null then null::uuid
        else private.rfqh2_verified_network_match_for_private_company(
          v_rfq.organization_id,c.id
        )
      end as network_company_id
    ) matched on true
    left join lateral (
      select case
        when matched.network_company_id is null then null::uuid
        else private.rfqh2_linked_supplier_organization(
          matched.network_company_id,v_rfq.organization_id
        )
      end as organization_id
    ) linked on true
    where ct.organization_id=v_rfq.organization_id
      and nullif(coalesce(ct.email_normalized,lower(btrim(ct.email))), '') is not null
      and (
        v_query is null
        or ct.full_name ilike '%'||v_query||'%'
        or coalesce(c.name,'') ilike '%'||v_query||'%'
        or coalesce(ct.email_normalized,lower(btrim(ct.email))) ilike '%'||lower(v_query)||'%'
      )
  ),
  network as (
    select
      case
        when linked.organization_id is not null
          then 'organization:'||linked.organization_id::text
        else 'network_company:'||nc.id::text
      end as identity_key,
      case when best.network_contact_id is not null
        then 'network_contact' else 'network_company' end as source,
      coalesce(nullif(btrim(nc.trading_name),''),nc.legal_name) as company_name,
      best.display_name as contact_name,
      best.email,
      nc.country_code,
      case
        when linked.organization_id is not null and best.email is not null then 'both'
        when linked.organization_id is not null then 'platform'
        else 'email'
      end as delivery_channel,
      null::uuid as supplier_company_id,
      null::uuid as supplier_contact_id,
      nc.id as supplier_network_company_id,
      best.network_contact_id as supplier_network_contact_id,
      linked.organization_id as supplier_organization_id,
      30 as priority,
      nc.updated_at as last_used_at
    from public.network_companies nc
    left join lateral (
      select *
      from private.rfqh2_best_network_contact(nc.id)
    ) best on true
    left join lateral (
      select private.rfqh2_linked_supplier_organization(
        nc.id,v_rfq.organization_id
      ) as organization_id
    ) linked on true
    where (v_network_allowed or (v_scoped_allowed and best.network_contact_id is not null and best.email is not null
      and private.super_ai1_e1b2_producer_eligible(p_rfq_id,nc.id,best.network_contact_id,best.email)))
      and nc.publication_status='published'
      and nc.archived_at is null
      and (
        best.email is not null
        or linked.organization_id is not null
      )
      and (
        v_query is null
        or nc.id::text=lower(v_query)
        or nc.legal_name ilike '%'||v_query||'%'
        or coalesce(nc.trading_name,'') ilike '%'||v_query||'%'
        or coalesce(nc.vat_id,'') ilike '%'||v_query||'%'
        or coalesce(nc.website_domain,'') ilike '%'||lower(v_query)||'%'
        or coalesce(best.display_name,'') ilike '%'||v_query||'%'
        or coalesce(best.email,'') ilike '%'||lower(v_query)||'%'
      )
  ),
  all_candidates as (
    select * from recent
    union all
    select * from private_contacts
    union all
    select * from network
  ),
  ranked as (
    select
      a.*,
      row_number() over(
        partition by a.identity_key
        order by a.priority,a.last_used_at desc nulls last,a.company_name
      ) as rn
    from all_candidates a
    where not exists (
      select 1
      from public.buyer_rfq_suppliers current
      where current.rfq_id=p_rfq_id
        and (
          current.identity_key=a.identity_key
          or (
            a.supplier_organization_id is not null
            and current.supplier_organization_id=a.supplier_organization_id
          )
          or (
            a.supplier_network_company_id is not null
            and current.supplier_network_company_id=a.supplier_network_company_id
          )
          or (
            a.supplier_company_id is not null
            and current.supplier_company_id=a.supplier_company_id
          )
          or (
            a.email is not null
            and current.supplier_email_normalized=a.email
          )
        )
    )
  ),
  limited as (
    select *
    from ranked
    where rn=1
    order by priority,last_used_at desc nulls last,company_name
    limit v_limit
  )
  select jsonb_build_object(
    'contract','RFQH2-supplier-candidates-v1',
    'rfq_id',v_rfq.id,
    'network_enabled',(v_network_allowed or v_scoped_allowed),
    'legacy_full_network',v_network_allowed,
    'network_scoped',v_scoped_allowed,
    'candidates',
    coalesce(jsonb_agg(jsonb_build_object(
      'identity_key',identity_key,
      'source',source,
      'company_name',company_name,
      'contact_name',contact_name,
      'email',email,
      'country_code',country_code,
      'delivery_channel',delivery_channel,
      'supplier_company_id',supplier_company_id,
      'supplier_contact_id',supplier_contact_id,
      'supplier_network_company_id',supplier_network_company_id,
      'supplier_network_contact_id',supplier_network_contact_id,
      'supplier_organization_id',supplier_organization_id,
      'last_used_at',last_used_at
    ) order by priority,last_used_at desc nulls last,company_name),'[]'::jsonb)
  )
  into v_result
  from limited;

  return coalesce(v_result,jsonb_build_object(
    'contract','RFQH2-supplier-candidates-v1',
    'rfq_id',v_rfq.id,
    'network_enabled',(v_network_allowed or v_scoped_allowed),
    'legacy_full_network',v_network_allowed,
    'network_scoped',v_scoped_allowed,
    'candidates','[]'::jsonb
  ));
end;
$$;
revoke all on function private.super_ai1_c2_scoped_candidates_core(uuid,text,integer) from public,anon,authenticated,service_role;
create or replace function private.distinta2_supplier_picker_impl(p_rfq_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_rfq public.buyer_rfq_campaigns%rowtype;
  v_network_allowed boolean := false;
  v_scoped_allowed boolean := false;
  v_scoped_countries text[] := '{}'::text[];
  v_families text[] := '{}'::text[];
  v_buyer_country text;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required' using errcode='42501';
  end if;

  select * into v_rfq
  from public.buyer_rfq_campaigns r
  where r.id=p_rfq_id
    and r.owner_user_id=v_user_id;
  if not found then
    raise exception 'RFQ not found or not owned by caller' using errcode='42501';
  end if;

  v_network_allowed := private.pa1_3_network_access_allowed_for(v_rfq.organization_id);
  v_scoped_allowed := not coalesce(v_network_allowed,false)
    and private.super_ai1_e1b2_owner_scope(p_rfq_id) is not null
    and private.netpro1b_allowed_for(v_rfq.organization_id,'producers','IT');
  if v_scoped_allowed then
    select coalesce(array_agg(c.country_code::text),'{}'::text[]) into v_scoped_countries
    from (select distinct country_code from public.network_companies
      where publication_status='published' and archived_at is null and country_code is not null) c
    where private.netpro1b_europe_country(c.country_code)
      and coalesce(private.netpro1b_allowed_for(v_rfq.organization_id,'producers',c.country_code),false);
  end if;
  if v_rfq.source_distinta_id is not null then
    v_families := private.distinta2_line_family_keys(v_rfq.source_distinta_id);
  end if;
  select o.country_code into v_buyer_country
  from public.organizations o where o.id=v_rfq.organization_id;

  with family_ids as (
    select f.id, coalesce(parent.canonical_key,f.canonical_key) as root_key, f.display_name
    from public.network_product_families f
    left join public.network_product_families parent on parent.id=f.parent_id
    where f.canonical_key=any(v_families)
       or parent.canonical_key=any(v_families)
  ),
  network_base as (
    select
      nc.id as network_company_id,
      coalesce(nullif(btrim(nc.trading_name),''),nc.legal_name) as company_name,
      nc.country_code,
      nc.verification_status,
      best.network_contact_id,
      best.display_name as contact_name,
      best.email,
      linked.organization_id
    from public.network_companies nc
    left join lateral (select * from private.rfqh2_best_network_contact(nc.id)) best on true
    left join lateral (
      select private.rfqh2_linked_supplier_organization(nc.id,v_rfq.organization_id) as organization_id
    ) linked on true
    where (v_network_allowed or (
      v_scoped_allowed and nc.country_code::text=any(v_scoped_countries)
      and best.network_contact_id is not null and best.email is not null
      and exists (select 1 from public.network_company_role_assignments a
        join public.network_company_roles r on r.id=a.role_id
        where a.company_id=nc.id and r.status='active'
          and r.canonical_key=private.netpro1b_module_role('producers'))
      and not exists (select 1 from public.organization_network_company_links l
        where l.network_company_id=nc.id and l.link_status='active')
      and exists (select 1 from public.network_contacts c
        where c.id=best.network_contact_id and c.company_id=nc.id
          and c.privacy_classification='company_channel'
          and c.verification_status='verified'
          and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null)
      and best.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      and not exists (select 1 from public.buyer_rfq_email_suppressions s where s.email_normalized=best.email)
    ))
      and nc.publication_status='published'
      and nc.archived_at is null
      and (exists(select 1 from public.network_saved_companies ns
        where ns.network_company_id=nc.id and ns.organization_id=v_rfq.organization_id and ns.user_id=v_user_id)
        or exists(select 1 from public.network_company_products np
          join family_ids fi on fi.id=np.product_family_id where np.company_id=nc.id))
  ),
  saved as (
    select
      case when nb.organization_id is not null then 'organization:'||nb.organization_id::text
           else 'network_company:'||nb.network_company_id::text end as identity_key,
      'saved'::text as grp,
      1 as grp_rank,
      case when nb.network_contact_id is not null then 'network_contact' else 'network_company' end as source,
      nb.company_name, nb.contact_name, nb.email, nb.country_code,
      case when nb.organization_id is not null and nb.email is not null then 'both'
           when nb.organization_id is not null then 'platform' else 'email' end as delivery_channel,
      null::uuid as supplier_company_id, null::uuid as supplier_contact_id,
      nb.network_company_id as supplier_network_company_id,
      nb.network_contact_id as supplier_network_contact_id,
      nb.organization_id as supplier_organization_id,
      (nb.email is not null or nb.organization_id is not null) as reachable,
      'Salvata nel Network'::text as reason,
      case when nb.email is not null or nb.organization_id is not null then 0 else 1 end as sort_rank,
      s.created_at as sort_at
    from public.network_saved_companies s
    join network_base nb on nb.network_company_id=s.network_company_id
    where s.organization_id=v_rfq.organization_id
      and s.user_id=v_user_id
  ),
  recent as (
    select
      s.identity_key,
      'recent'::text as grp, 2 as grp_rank,
      'recent'::text as source,
      s.supplier_name as company_name, null::text as contact_name,
      s.supplier_email_normalized as email, null::text as country_code,
      s.delivery_channel,
      s.supplier_company_id, s.supplier_contact_id,
      s.supplier_network_company_id, s.supplier_network_contact_id,
      s.supplier_organization_id,
      (s.supplier_email_normalized is not null or s.supplier_organization_id is not null) as reachable,
      ('Usato in '||count(distinct s.rfq_id)::text||case when count(distinct s.rfq_id)=1 then ' richiesta' else ' richieste' end) as reason,
      0 as sort_rank,
      max(s.created_at) as sort_at
    from public.buyer_rfq_suppliers s
    join public.buyer_rfq_campaigns r on r.id=s.rfq_id
    where r.organization_id=v_rfq.organization_id
      and r.owner_user_id=v_user_id
      and s.rfq_id<>p_rfq_id
      and (v_network_allowed or not (s.supplier_network_company_id is not null or s.supplier_network_contact_id is not null or s.identity_source in ('network_company','network_contact') or s.identity_key like 'network_company:%')
        or (v_scoped_allowed and s.supplier_network_company_id is not null and s.supplier_network_contact_id is not null and s.supplier_email_normalized is not null and s.supplier_organization_id is null and s.supplier_company_id is null and s.supplier_contact_id is null and s.delivery_channel='email' and s.identity_source='network_contact' and s.identity_key='network_company:'||s.supplier_network_company_id::text and private.super_ai1_e1b2_producer_eligible(p_rfq_id,s.supplier_network_company_id,s.supplier_network_contact_id,s.supplier_email_normalized)))
    group by s.identity_key,s.supplier_name,s.supplier_email_normalized,s.delivery_channel,
      s.supplier_company_id,s.supplier_contact_id,s.supplier_network_company_id,
      s.supplier_network_contact_id,s.supplier_organization_id
  ),
  contacts as (
    select
      case when c.id is not null then 'private_company:'||c.id::text
           else 'email:'||coalesce(ct.email_normalized,lower(btrim(ct.email))) end as identity_key,
      'contacts'::text as grp, 3 as grp_rank,
      'private_contact'::text as source,
      coalesce(c.name,ct.full_name) as company_name, ct.full_name as contact_name,
      coalesce(ct.email_normalized,lower(btrim(ct.email))) as email, c.country as country_code,
      'email'::text as delivery_channel,
      c.id as supplier_company_id, ct.id as supplier_contact_id,
      null::uuid as supplier_network_company_id, null::uuid as supplier_network_contact_id,
      null::uuid as supplier_organization_id,
      true as reachable,
      'Nei tuoi contatti'::text as reason,
      0 as sort_rank,
      ct.created_at as sort_at
    from public.contacts ct
    left join public.companies c on c.id=ct.company_id and c.organization_id=ct.organization_id
    where ct.organization_id=v_rfq.organization_id
      and nullif(coalesce(ct.email_normalized,lower(btrim(ct.email))),'') is not null
  ),
  recommended as (
    select
      case when nb.organization_id is not null then 'organization:'||nb.organization_id::text
           else 'network_company:'||nb.network_company_id::text end as identity_key,
      'recommended'::text as grp, 4 as grp_rank,
      case when nb.network_contact_id is not null then 'network_contact' else 'network_company' end as source,
      nb.company_name, nb.contact_name, nb.email, nb.country_code,
      case when nb.organization_id is not null and nb.email is not null then 'both'
           when nb.organization_id is not null then 'platform' else 'email' end as delivery_channel,
      null::uuid, null::uuid,
      nb.network_company_id, nb.network_contact_id, nb.organization_id,
      true as reachable,
      concat_ws(' · ',
        string_agg(distinct case fi.root_key
          when 'tubes_pipes' then 'Tubi'
          when 'flat_products' then 'Prodotti piani'
          when 'long_products' then 'Prodotti lunghi'
          else fi.display_name end, ', '),
        case min(case role.canonical_key when 'producer' then 0 when 'trader_distributor' then 1
                      when 'processor_service_provider' then 2 else 3 end)
          when 0 then 'Produttore' when 1 then 'Distributore' when 2 then 'Lavorazioni' else null end
      ) as reason,
      (min(case role.canonical_key when 'producer' then 0 when 'trader_distributor' then 1
                when 'processor_service_provider' then 2 else 3 end) * 10
        + case when nb.verification_status='verified' then 0 else 1 end * 4
        + case when v_buyer_country is not null and nb.country_code=v_buyer_country then 0 else 2 end) as sort_rank,
      null::timestamptz as sort_at
    from network_base nb
    join public.network_company_products p on p.company_id=nb.network_company_id
    join family_ids fi on fi.id=p.product_family_id
    left join public.network_company_role_assignments ra on ra.company_id=nb.network_company_id
    left join public.network_company_roles role on role.id=ra.role_id
    where (nb.email is not null or nb.organization_id is not null)
    group by nb.network_company_id,nb.company_name,nb.contact_name,nb.email,nb.country_code,
      nb.verification_status,nb.network_contact_id,nb.organization_id
  ),
  all_candidates as (
    select * from saved
    union all select * from recent
    union all select * from contacts
    union all select * from recommended
  ),
  not_in_rfq as (
    select a.*
    from all_candidates a
    where not exists (
      select 1 from public.buyer_rfq_suppliers current
      where current.rfq_id=p_rfq_id
        and (
          current.identity_key=a.identity_key
          or (a.supplier_organization_id is not null and current.supplier_organization_id=a.supplier_organization_id)
          or (a.supplier_network_company_id is not null and current.supplier_network_company_id=a.supplier_network_company_id)
          or (a.supplier_company_id is not null and current.supplier_company_id=a.supplier_company_id)
          or (a.email is not null and current.supplier_email_normalized=a.email)
        )
    )
  ),
  deduped as (
    -- The first group wins: a saved company that is also recommended shows once, as saved.
    select *, row_number() over (
      partition by coalesce(supplier_organization_id::text, supplier_network_company_id::text, email, identity_key)
      order by grp_rank, sort_rank, sort_at desc nulls last, company_name
    ) as rn
    from not_in_rfq
  ),
  limited as (
    select *, row_number() over (
      partition by grp order by sort_rank, sort_at desc nulls last, company_name
    ) as grp_pos
    from deduped
    where rn=1
  )
  select jsonb_build_object(
    'contract','DISTINTA2-supplier-picker-v1',
    'rfq_id',v_rfq.id,
    'network_enabled',(v_network_allowed or v_scoped_allowed),
    'legacy_full_network',v_network_allowed,
    'network_scoped',v_scoped_allowed,
    'families',to_jsonb(v_families),
    'candidates',coalesce(jsonb_agg(jsonb_build_object(
      'group',grp,
      'reachable',reachable,
      'reason',reason,
      'identity_key',identity_key,
      'source',source,
      'company_name',company_name,
      'contact_name',contact_name,
      'email',email,
      'country_code',country_code,
      'delivery_channel',delivery_channel,
      'supplier_company_id',supplier_company_id,
      'supplier_contact_id',supplier_contact_id,
      'supplier_network_company_id',supplier_network_company_id,
      'supplier_network_contact_id',supplier_network_contact_id,
      'supplier_organization_id',supplier_organization_id,
      'last_used_at',sort_at
    ) order by grp_rank, grp_pos),'[]'::jsonb)
  )
  into v_result
  from limited
  where grp_pos <= case grp when 'recommended' then 24 else 30 end;

  return v_result;
end;
$$;
create or replace function private.rfqh2_supplier_candidates_impl(
  p_rfq_id uuid,
  p_query text default null,
  p_limit integer default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_rfq public.buyer_rfq_campaigns%rowtype;
  v_query text := nullif(btrim(coalesce(p_query,'')),'');
  v_limit integer := greatest(1,least(coalesce(p_limit,30),60));
  v_network_allowed boolean := false;
  v_scoped_allowed boolean := false;
  v_scoped_countries text[] := '{}'::text[];
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required' using errcode='42501';
  end if;

  select *
  into v_rfq
  from public.buyer_rfq_campaigns r
  where r.id=p_rfq_id
    and r.owner_user_id=v_user_id;

  if not found then
    raise exception 'RFQ not found or not owned by caller' using errcode='42501';
  end if;

  v_network_allowed :=
    private.pa1_3_network_access_allowed_for(v_rfq.organization_id);
  v_scoped_allowed := not coalesce(v_network_allowed,false)
    and private.super_ai1_e1b2_owner_scope(p_rfq_id) is not null
    and private.netpro1b_allowed_for(v_rfq.organization_id,'producers','IT');
  if v_scoped_allowed and v_query is not null and (select count(*) from (
    select 1 from public.network_companies n where n.publication_status='published' and n.archived_at is null
      and (n.legal_name ilike '%'||v_query||'%' or coalesce(n.trading_name,'') ilike '%'||v_query||'%'
        or coalesce(n.vat_id,'') ilike '%'||v_query||'%' or coalesce(n.website_domain,'') ilike '%'||lower(v_query)||'%')
    limit 65) hints)<=64 then
    return private.super_ai1_c2_scoped_candidates_core(p_rfq_id,p_query,p_limit);
  end if;
  if v_scoped_allowed then
    select coalesce(array_agg(c.country_code::text),'{}'::text[]) into v_scoped_countries
    from (select distinct country_code from public.network_companies
      where publication_status='published' and archived_at is null and country_code is not null) c
    where private.netpro1b_europe_country(c.country_code)
      and coalesce(private.netpro1b_allowed_for(v_rfq.organization_id,'producers',c.country_code),false);
  end if;

  with recent as (
    select
      s.identity_key,
      'recent'::text as source,
      s.supplier_name as company_name,
      null::text as contact_name,
      s.supplier_email_normalized as email,
      null::text as country_code,
      s.delivery_channel,
      s.supplier_company_id,
      s.supplier_contact_id,
      s.supplier_network_company_id,
      s.supplier_network_contact_id,
      s.supplier_organization_id,
      10 as priority,
      max(s.created_at) as last_used_at
    from public.buyer_rfq_suppliers s
    join public.buyer_rfq_campaigns r on r.id=s.rfq_id
    where r.organization_id=v_rfq.organization_id
      and r.owner_user_id=v_user_id
      and s.rfq_id<>p_rfq_id
      and (v_network_allowed or not (s.supplier_network_company_id is not null or s.supplier_network_contact_id is not null or s.identity_source in ('network_company','network_contact') or s.identity_key like 'network_company:%')
        or (v_scoped_allowed and s.supplier_network_company_id is not null and s.supplier_network_contact_id is not null and s.supplier_email_normalized is not null and s.supplier_organization_id is null and s.supplier_company_id is null and s.supplier_contact_id is null and s.delivery_channel='email' and s.identity_source='network_contact' and s.identity_key='network_company:'||s.supplier_network_company_id::text and private.super_ai1_e1b2_producer_eligible(p_rfq_id,s.supplier_network_company_id,s.supplier_network_contact_id,s.supplier_email_normalized)))
      and (
        v_query is null
        or coalesce(s.supplier_name,'') ilike '%'||v_query||'%'
        or coalesce(s.supplier_email_normalized,'') ilike '%'||lower(v_query)||'%'
      )
    group by
      s.identity_key,s.supplier_name,s.supplier_email_normalized,
      s.delivery_channel,s.supplier_company_id,s.supplier_contact_id,
      s.supplier_network_company_id,s.supplier_network_contact_id,
      s.supplier_organization_id
  ),
  private_contacts as (
    select
      case
        when linked.organization_id is not null
          then 'organization:'||linked.organization_id::text
        when matched.network_company_id is not null
          then 'network_company:'||matched.network_company_id::text
        when c.id is not null
          then 'private_company:'||c.id::text
        else 'email:'||coalesce(ct.email_normalized,lower(btrim(ct.email)))
      end as identity_key,
      'private_contact'::text as source,
      coalesce(c.name,ct.full_name) as company_name,
      ct.full_name as contact_name,
      coalesce(ct.email_normalized,lower(btrim(ct.email))) as email,
      c.country as country_code,
      case when linked.organization_id is not null then 'both' else 'email' end as delivery_channel,
      c.id as supplier_company_id,
      ct.id as supplier_contact_id,
      matched.network_company_id as supplier_network_company_id,
      null::uuid as supplier_network_contact_id,
      linked.organization_id as supplier_organization_id,
      20 as priority,
      ct.created_at as last_used_at
    from public.contacts ct
    left join public.companies c
      on c.id=ct.company_id
     and c.organization_id=ct.organization_id
    left join lateral (
      select case
        when c.id is null then null::uuid
        else private.rfqh2_verified_network_match_for_private_company(
          v_rfq.organization_id,c.id
        )
      end as network_company_id
    ) matched on true
    left join lateral (
      select case
        when matched.network_company_id is null then null::uuid
        else private.rfqh2_linked_supplier_organization(
          matched.network_company_id,v_rfq.organization_id
        )
      end as organization_id
    ) linked on true
    where ct.organization_id=v_rfq.organization_id
      and nullif(coalesce(ct.email_normalized,lower(btrim(ct.email))), '') is not null
      and (
        v_query is null
        or ct.full_name ilike '%'||v_query||'%'
        or coalesce(c.name,'') ilike '%'||v_query||'%'
        or coalesce(ct.email_normalized,lower(btrim(ct.email))) ilike '%'||lower(v_query)||'%'
      )
  ),
  network as (
    select
      case
        when linked.organization_id is not null
          then 'organization:'||linked.organization_id::text
        else 'network_company:'||nc.id::text
      end as identity_key,
      case when best.network_contact_id is not null
        then 'network_contact' else 'network_company' end as source,
      coalesce(nullif(btrim(nc.trading_name),''),nc.legal_name) as company_name,
      best.display_name as contact_name,
      best.email,
      nc.country_code,
      case
        when linked.organization_id is not null and best.email is not null then 'both'
        when linked.organization_id is not null then 'platform'
        else 'email'
      end as delivery_channel,
      null::uuid as supplier_company_id,
      null::uuid as supplier_contact_id,
      nc.id as supplier_network_company_id,
      best.network_contact_id as supplier_network_contact_id,
      linked.organization_id as supplier_organization_id,
      30 as priority,
      nc.updated_at as last_used_at
    from public.network_companies nc
    left join lateral (
      select *
      from private.rfqh2_best_network_contact(nc.id)
    ) best on true
    left join lateral (
      select private.rfqh2_linked_supplier_organization(
        nc.id,v_rfq.organization_id
      ) as organization_id
    ) linked on true
    where (v_network_allowed or (
      v_scoped_allowed and nc.country_code::text=any(v_scoped_countries)
      and best.network_contact_id is not null and best.email is not null
      and exists (select 1 from public.network_company_role_assignments a
        join public.network_company_roles r on r.id=a.role_id
        where a.company_id=nc.id and r.status='active'
          and r.canonical_key=private.netpro1b_module_role('producers'))
      and not exists (select 1 from public.organization_network_company_links l
        where l.network_company_id=nc.id and l.link_status='active')
      and exists (select 1 from public.network_contacts c
        where c.id=best.network_contact_id and c.company_id=nc.id
          and c.privacy_classification='company_channel'
          and c.verification_status='verified'
          and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null)
      and best.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      and not exists (select 1 from public.buyer_rfq_email_suppressions s where s.email_normalized=best.email)
    ))
      and nc.publication_status='published'
      and nc.archived_at is null
      and (
        best.email is not null
        or linked.organization_id is not null
      )
      and (
        v_query is null
        or nc.id::text=lower(v_query)
        or nc.legal_name ilike '%'||v_query||'%'
        or coalesce(nc.trading_name,'') ilike '%'||v_query||'%'
        or coalesce(nc.vat_id,'') ilike '%'||v_query||'%'
        or coalesce(nc.website_domain,'') ilike '%'||lower(v_query)||'%'
        or coalesce(best.display_name,'') ilike '%'||v_query||'%'
        or coalesce(best.email,'') ilike '%'||lower(v_query)||'%'
      )
  ),
  all_candidates as (
    select * from recent
    union all
    select * from private_contacts
    union all
    select * from network
  ),
  ranked as (
    select
      a.*,
      row_number() over(
        partition by a.identity_key
        order by a.priority,a.last_used_at desc nulls last,a.company_name
      ) as rn
    from all_candidates a
    where not exists (
      select 1
      from public.buyer_rfq_suppliers current
      where current.rfq_id=p_rfq_id
        and (
          current.identity_key=a.identity_key
          or (
            a.supplier_organization_id is not null
            and current.supplier_organization_id=a.supplier_organization_id
          )
          or (
            a.supplier_network_company_id is not null
            and current.supplier_network_company_id=a.supplier_network_company_id
          )
          or (
            a.supplier_company_id is not null
            and current.supplier_company_id=a.supplier_company_id
          )
          or (
            a.email is not null
            and current.supplier_email_normalized=a.email
          )
        )
    )
  ),
  limited as (
    select *
    from ranked
    where rn=1
    order by priority,last_used_at desc nulls last,company_name
    limit v_limit
  )
  select jsonb_build_object(
    'contract','RFQH2-supplier-candidates-v1',
    'rfq_id',v_rfq.id,
    'network_enabled',(v_network_allowed or v_scoped_allowed),
    'legacy_full_network',v_network_allowed,
    'network_scoped',v_scoped_allowed,
    'candidates',
    coalesce(jsonb_agg(jsonb_build_object(
      'identity_key',identity_key,
      'source',source,
      'company_name',company_name,
      'contact_name',contact_name,
      'email',email,
      'country_code',country_code,
      'delivery_channel',delivery_channel,
      'supplier_company_id',supplier_company_id,
      'supplier_contact_id',supplier_contact_id,
      'supplier_network_company_id',supplier_network_company_id,
      'supplier_network_contact_id',supplier_network_contact_id,
      'supplier_organization_id',supplier_organization_id,
      'last_used_at',last_used_at
    ) order by priority,last_used_at desc nulls last,company_name),'[]'::jsonb)
  )
  into v_result
  from limited;

  return coalesce(v_result,jsonb_build_object(
    'contract','RFQH2-supplier-candidates-v1',
    'rfq_id',v_rfq.id,
    'network_enabled',(v_network_allowed or v_scoped_allowed),
    'legacy_full_network',v_network_allowed,
    'network_scoped',v_scoped_allowed,
    'candidates','[]'::jsonb
  ));
end;
$$;
notify pgrst,'reload schema';
