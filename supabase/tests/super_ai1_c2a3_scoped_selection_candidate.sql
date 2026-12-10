-- B2.C2.A3 selective RFQH2 bridge. Disposable candidate, NOT migration.
-- Actual hosted add_supplier prosrc exactly matched canonical blob 6fc4ee9.
do $source_gate$ begin
  if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres'
    or not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh2_add_supplier_impl(uuid,text,text,text,uuid,uuid,uuid,uuid,uuid)')
      and md5(p.prosrc)='168493878d6b9b160980c814b675dfe6' and p.prosecdef
      and p.proconfig=array['search_path=""'] and pg_get_userbyid(p.proowner)='postgres'
      and has_function_privilege('authenticated',p.oid,'execute')
      and not has_function_privilege('anon',p.oid,'execute')
      and not has_function_privilege('service_role',p.oid,'execute'))
    or (select p.prosrc from pg_proc p where p.oid=to_regprocedure('private.super_ai1_c2_require_legacy(uuid)')) is distinct from '
begin
  if current_setting(''transaction_isolation'')<>''read committed'' then raise exception ''C2_ISOLATION'' using errcode=''40001''; end if;
  perform 1 from public.buyer_rfq_campaigns where id=p_rfq for update nowait;
  if not found then raise exception ''C2_LEGACY_SCOPE'' using errcode=''42501''; end if;
  if exists(select 1 from private.super_ai1_c1_admissions where rfq_id=p_rfq)
     or exists(select 1 from private.super_ai1_e1b2_confirmations where rfq_id=p_rfq)
  then raise exception ''C2_TRUSTED_ROUTE_REQUIRED'' using errcode=''42501''; end if;
end;
'
  then raise exception 'C2A3_SELECTION_SOURCE_DRIFT' using errcode='55000'; end if;
end $source_gate$;

create or replace function private.rfqh2_add_supplier_impl(
  p_rfq_id uuid,
  p_identity_source text default 'manual',
  p_supplier_name text default null,
  p_supplier_email text default null,
  p_supplier_company_id uuid default null,
  p_supplier_contact_id uuid default null,
  p_supplier_network_company_id uuid default null,
  p_supplier_network_contact_id uuid default null,
  p_supplier_organization_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_rfq public.buyer_rfq_campaigns%rowtype;
  v_source text := lower(btrim(coalesce(p_identity_source,'manual')));
  v_name text := nullif(btrim(coalesce(p_supplier_name,'')),'');
  v_email text := nullif(lower(btrim(coalesce(p_supplier_email,''))),'');
  v_private_company_id uuid := p_supplier_company_id;
  v_private_contact_id uuid := p_supplier_contact_id;
  v_network_company_id uuid := p_supplier_network_company_id;
  v_network_contact_id uuid := p_supplier_network_contact_id;
  v_supplier_org_id uuid := p_supplier_organization_id;
  v_network_match uuid;
  v_scoped_network boolean := false;
  v_resolution text := 'manual';
  v_identity_key text;
  v_delivery_channel text;
  v_id uuid;
  v_count integer;
  v_contact record;
  v_company record;
  v_network record;
  v_org_name text;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required' using errcode='42501';
  end if;

  select *
  into v_rfq
  from public.buyer_rfq_campaigns r
  where r.id=p_rfq_id
    and r.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'RFQ not found or not owned by caller' using errcode='42501';
  end if;

  if v_rfq.status not in ('draft','ready') then
    raise exception 'Suppliers can only be added before launch';
  end if;

  select count(*)::integer
  into v_count
  from public.buyer_rfq_suppliers s
  where s.rfq_id=p_rfq_id;

  if v_count>=100 then
    raise exception 'Maximum 100 suppliers per RFQ';
  end if;

  if v_source not in (
    'manual','recent','private_contact','private_company',
    'network_contact','network_company','platform_organization'
  ) then
    raise exception 'Unsupported supplier identity source';
  end if;

  -- Same accepted C1 explicit company/contact/email path. No full Network grant.
  v_scoped_network := not coalesce(private.pa1_3_network_access_allowed_for(v_rfq.organization_id),false)
    and (v_network_company_id is not null or v_network_contact_id is not null or v_source in ('network_company','network_contact'));
  if v_scoped_network then
    perform private.super_ai1_e1b2_session();
    if v_source not in ('network_company','network_contact','recent')
      or v_private_company_id is not null or v_private_contact_id is not null
      or v_supplier_org_id is not null or v_network_company_id is null
      or v_network_contact_id is null or v_email is null
      or not coalesce(private.super_ai1_e1b2_producer_eligible(p_rfq_id,v_network_company_id,v_network_contact_id,v_email),false)
    then raise exception 'Scoped Network recipient is no longer eligible' using errcode='42501'; end if;
    select coalesce(nullif(btrim(c.trading_name),''),c.legal_name) into v_name from public.network_companies c where c.id=v_network_company_id;
    v_source:='network_contact'; v_resolution:='network_identity';
  else
  -- Resolve exact private contact first when explicitly selected or when a manual email matches.
  if v_private_contact_id is not null then
    select
      ct.id as contact_id,
      ct.company_id,
      ct.full_name,
      coalesce(ct.email_normalized,lower(btrim(ct.email))) as email,
      c.name as company_name
    into v_contact
    from public.contacts ct
    left join public.companies c
      on c.id=ct.company_id
     and c.organization_id=ct.organization_id
    where ct.id=v_private_contact_id
      and ct.organization_id=v_rfq.organization_id;

    if not found then
      raise exception 'Private supplier contact not found in buyer organization';
    end if;

    v_private_company_id := v_contact.company_id;
    v_name := coalesce(v_contact.company_name,v_contact.full_name,v_name);
    v_email := coalesce(v_contact.email,v_email);
    v_source := 'private_contact';
    v_resolution := 'private_identity';
  elsif v_private_company_id is null and v_email is not null then
    select
      ct.id as contact_id,
      ct.company_id,
      ct.full_name,
      coalesce(ct.email_normalized,lower(btrim(ct.email))) as email,
      c.name as company_name
    into v_contact
    from public.contacts ct
    left join public.companies c
      on c.id=ct.company_id
     and c.organization_id=ct.organization_id
    where ct.organization_id=v_rfq.organization_id
      and coalesce(ct.email_normalized,lower(btrim(ct.email)))=v_email
    order by ct.created_at desc,ct.id
    limit 1;

    if found then
      v_private_contact_id := v_contact.contact_id;
      v_private_company_id := v_contact.company_id;
      v_name := coalesce(v_contact.company_name,v_contact.full_name,v_name);
      v_email := v_contact.email;
      if v_source='manual' then
        v_source := 'private_contact';
      end if;
      v_resolution := 'email_matched_private_contact';
    end if;
  end if;

  -- Resolve an explicitly selected private company and choose a usable contact if needed.
  if v_private_company_id is not null then
    select c.id,c.name,c.country,c.vat_number_normalized
    into v_company
    from public.companies c
    where c.id=v_private_company_id
      and c.organization_id=v_rfq.organization_id;

    if not found then
      raise exception 'Private supplier company not found in buyer organization';
    end if;

    v_name := coalesce(v_company.name,v_name);

    if v_private_contact_id is null then
      select
        ct.id as contact_id,
        coalesce(ct.email_normalized,lower(btrim(ct.email))) as email,
        ct.full_name
      into v_contact
      from public.contacts ct
      where ct.organization_id=v_rfq.organization_id
        and ct.company_id=v_private_company_id
        and nullif(coalesce(ct.email_normalized,lower(btrim(ct.email))), '') is not null
      order by
        case when coalesce(ct.role,'') ilike '%acquist%' then 0 else 1 end,
        ct.created_at desc,
        ct.id
      limit 1;

      if found then
        v_private_contact_id := v_contact.contact_id;
        v_email := coalesce(v_email,v_contact.email);
      end if;
    end if;

    if v_resolution='manual' then
      v_resolution := 'private_identity';
    end if;

    v_network_match :=
      private.rfqh2_verified_network_match_for_private_company(
        v_rfq.organization_id,
        v_private_company_id
      );

    if v_network_match is not null then
      v_network_company_id := v_network_match;
      v_supplier_org_id :=
        private.rfqh2_linked_supplier_organization(
          v_network_company_id,
          v_rfq.organization_id
        );
      v_resolution := 'verified_vat_network_match';
    end if;
  end if;

  -- Resolve selected Network contact/company, but only for Network-entitled buyers.
  if v_network_contact_id is not null then
    if not private.pa1_3_network_access_allowed_for(v_rfq.organization_id) then
      raise exception 'Network access required for Network supplier selection' using errcode='42501';
    end if;

    select
      nc.id as contact_id,
      nc.company_id,
      nc.display_name,
      lower(btrim(nc.email)) as email,
      c.legal_name,
      c.trading_name
    into v_network
    from public.network_contacts nc
    join public.network_companies c on c.id=nc.company_id
    where nc.id=v_network_contact_id
      and c.publication_status='published'
      and c.archived_at is null
      and nc.publication_status='published'
      and nc.archived_at is null
      and nc.email is not null
      and nullif(btrim(nc.email),'') is not null
      and nc.privacy_review_expires_at is not null
      and nc.privacy_review_expires_at>now()
      and (
        (
          nc.privacy_classification='company_channel'
          and nc.privacy_legal_basis='not_applicable_company_data'
          and nc.lia_status='not_required'
          and nc.art14_status='not_required'
        )
        or
        (
          nc.privacy_classification='personal_contact'
          and nc.privacy_legal_basis='art6_1_f_legitimate_interest'
          and nc.lia_status='passed'
          and nc.art14_status in ('delivered','exempt_documented')
        )
      );

    if not found then
      raise exception 'Network contact is not available for supplier selection';
    end if;

    v_network_company_id := v_network.company_id;
    v_name := coalesce(v_network.trading_name,v_network.legal_name,v_network.display_name,v_name);
    v_email := coalesce(v_network.email,v_email);
    v_source := 'network_contact';
    v_resolution := 'network_identity';
  end if;

  if v_network_company_id is not null then
    if not private.pa1_3_network_access_allowed_for(v_rfq.organization_id) then
      raise exception 'Network access required for Network supplier selection' using errcode='42501';
    end if;

    select
      c.id,
      c.legal_name,
      c.trading_name
    into v_network
    from public.network_companies c
    where c.id=v_network_company_id
      and c.publication_status='published'
      and c.archived_at is null;

    if not found then
      raise exception 'Network supplier company not available';
    end if;

    v_name := coalesce(v_network.trading_name,v_network.legal_name,v_name);

    if v_network_contact_id is null then
      select *
      into v_contact
      from private.rfqh2_best_network_contact(v_network_company_id);

      if found then
        v_network_contact_id := v_contact.network_contact_id;
        v_email := coalesce(v_email,v_contact.email);
      end if;
    end if;

    v_supplier_org_id := coalesce(
      v_supplier_org_id,
      private.rfqh2_linked_supplier_organization(
        v_network_company_id,
        v_rfq.organization_id
      )
    );

    if v_source not in ('network_contact','private_contact','private_company') then
      v_source := 'network_company';
    end if;
    if v_resolution not in ('verified_vat_network_match') then
      v_resolution := 'network_identity';
    end if;
  end if;

  end if; -- original private/legacy resolution

  -- Direct registered organization selection is reserved for already-linked platform suppliers.
  if v_supplier_org_id is not null then
    if v_supplier_org_id=v_rfq.organization_id then
      raise exception 'Buyer organization cannot be added as its own supplier';
    end if;

    select o.name
    into v_org_name
    from public.organizations o
    where o.id=v_supplier_org_id;

    if v_org_name is null then
      raise exception 'Supplier organization not found';
    end if;

    v_name := coalesce(v_name,v_org_name);
    if v_source='manual' then
      v_source := 'platform_organization';
    end if;
    if v_resolution='manual' then
      v_resolution := 'registered_organization';
    end if;
  end if;

  if v_email is not null
     and v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Supplier email is invalid';
  end if;

  if v_name is not null and char_length(v_name)>200 then
    raise exception 'Supplier name is too long';
  end if;

  if v_supplier_org_id is null
     and v_network_company_id is null
     and v_private_company_id is null
     and v_email is null then
    raise exception 'At least one supplier identity is required';
  end if;

  v_identity_key := case
    when v_supplier_org_id is not null
      then 'organization:' || v_supplier_org_id::text
    when v_network_company_id is not null
      then 'network_company:' || v_network_company_id::text
    when v_private_company_id is not null
      then 'private_company:' || v_private_company_id::text
    else 'email:' || v_email
  end;

  if exists (
    select 1
    from public.buyer_rfq_suppliers s
    where s.rfq_id=p_rfq_id
      and (
        s.identity_key=v_identity_key
        or (
          v_supplier_org_id is not null
          and s.supplier_organization_id=v_supplier_org_id
        )
        or (
          v_network_company_id is not null
          and s.supplier_network_company_id=v_network_company_id
        )
        or (
          v_private_company_id is not null
          and s.supplier_company_id=v_private_company_id
        )
        or (
          v_email is not null
          and s.supplier_email_normalized=v_email
        )
      )
  ) then
    raise exception 'Supplier already added to this RFQ';
  end if;

  v_delivery_channel := case
    when v_supplier_org_id is not null and v_email is not null then 'both'
    when v_supplier_org_id is not null then 'platform'
    else 'email'
  end;

  if v_delivery_channel='email' and v_email is null then
    raise exception 'Supplier has no usable email or registered platform organization';
  end if;

  insert into public.buyer_rfq_suppliers(
    rfq_id,
    owner_user_id,
    supplier_organization_id,
    supplier_network_company_id,
    supplier_name,
    supplier_email,
    supplier_email_normalized,
    supplier_company_id,
    supplier_contact_id,
    supplier_network_contact_id,
    identity_source,
    identity_key,
    resolution_status,
    resolved_at,
    delivery_channel
  ) values (
    p_rfq_id,
    v_user_id,
    v_supplier_org_id,
    v_network_company_id,
    v_name,
    v_email,
    v_email,
    v_private_company_id,
    v_private_contact_id,
    v_network_contact_id,
    v_source,
    v_identity_key,
    v_resolution,
    now(),
    v_delivery_channel
  )
  returning id into v_id;

  return v_id;
exception
  when unique_violation then
    raise exception 'Supplier already added to this RFQ';
end;
$$;

-- The old C1 boundary also denied scoped Network RFQs before a pin existed.
-- Keep it when combining A1's permanent pin with the earlier scoped selection.
create or replace function private.super_ai1_c2_require_legacy(p_rfq uuid)
returns void language plpgsql volatile security invoker set search_path='' set lock_timeout='1500ms' as $c2$
begin
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'C2_ISOLATION' using errcode='40001'; end if;
  perform 1 from public.buyer_rfq_campaigns where id=p_rfq for update nowait;
  if not found then raise exception 'C2_LEGACY_SCOPE' using errcode='42501'; end if;
  if exists(select 1 from private.super_ai1_c1_admissions where rfq_id=p_rfq)
     or exists(select 1 from private.super_ai1_e1b2_confirmations where rfq_id=p_rfq)
     or exists(select 1 from public.buyer_rfq_campaigns r join public.buyer_rfq_suppliers s on s.rfq_id=r.id
       where r.id=p_rfq and not coalesce(private.pa1_3_network_access_allowed_for(r.organization_id),false)
         and (s.supplier_network_company_id is not null or s.supplier_network_contact_id is not null or s.identity_source in ('network_company','network_contact') or s.identity_key like 'network_company:%'))
  then raise exception 'C2_TRUSTED_ROUTE_REQUIRED' using errcode='42501'; end if;
end;
$c2$;

-- Existing RLS is unchanged. Direct caller inserts cannot manufacture a
-- scoped supplier identity; only the canonical validated writer may insert it.
create function private.super_ai1_c2_scoped_supplier_insert_guard()
returns trigger language plpgsql security invoker set search_path='' as $fn$
declare v_org uuid;
begin
  if auth.uid() is null then return new; end if;
  if (new.supplier_network_company_id is not null or new.supplier_network_contact_id is not null or new.identity_source in ('network_company','network_contact') or new.identity_key like 'network_company:%') then
    select r.organization_id into v_org from public.buyer_rfq_campaigns r where r.id=new.rfq_id
      and r.owner_user_id=auth.uid() and new.owner_user_id=auth.uid();
    if not found then raise exception 'Scoped Network recipient is no longer eligible' using errcode='42501'; end if;
    if not coalesce(private.pa1_3_network_access_allowed_for(v_org),false) then
      if not has_function_privilege(current_user,'private.super_ai1_e1b2_producer_eligible(uuid,uuid,uuid,text)','execute')
      then raise exception 'Use canonical supplier selection' using errcode='42501'; end if;
      if not coalesce(new.status='draft' and new.supplier_email=new.supplier_email_normalized
        and new.supplier_network_company_id is not null and new.supplier_network_contact_id is not null
        and new.supplier_email_normalized is not null and new.supplier_organization_id is null
        and new.supplier_company_id is null and new.supplier_contact_id is null and new.delivery_channel='email'
        and new.identity_source='network_contact' and new.identity_key='network_company:'||new.supplier_network_company_id::text
        and private.super_ai1_e1b2_producer_eligible(new.rfq_id,new.supplier_network_company_id,new.supplier_network_contact_id,new.supplier_email_normalized),false)
      then raise exception 'Scoped Network recipient is no longer eligible' using errcode='42501'; end if;
    end if;
  end if;
  return new;
end;
$fn$;
revoke all on function private.super_ai1_c2_scoped_supplier_insert_guard() from public,anon,authenticated,service_role;
create trigger super_ai1_c2_scoped_supplier_insert_guard before insert on public.buyer_rfq_suppliers
for each row execute function private.super_ai1_c2_scoped_supplier_insert_guard();
notify pgrst,'reload schema';
