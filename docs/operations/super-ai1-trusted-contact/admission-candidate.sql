-- TCI.E.1: reviewed source candidate only. Not a migration or activation.
-- Founder-approved automatic company-channel qualification; no new recipient
-- authorization endpoint, no changes to role/territory/tenant/send confirmation.
-- Only run in an isolated rehearsal or a separately qualified protected batch.
do $precondition$
begin
  if current_user <> 'postgres'
     or to_regclass('private.netcontact1_verified_company_mailboxes') is null
     or to_regprocedure('private.super_ai1_tci_auto_company_contact(uuid,uuid,text)') is not null
     or (select md5(prosrc) from pg_proc where oid=to_regprocedure('private.distinta2_supplier_picker_impl(uuid)')) is distinct from '8bac3047f2bede139e6dca2f8afee3b3'
     or (select md5(prosrc) from pg_proc where oid=to_regprocedure('private.rfqh2_supplier_candidates_impl(uuid,text,integer)')) is distinct from '435a0782bc521f2eb6d034823d718c71'
     or (select md5(prosrc) from pg_proc where oid=to_regprocedure('private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean)')) is distinct from 'bde8ea6266d03cd4dae86279924731a9'
     or (select md5(prosrc) from pg_proc where oid=to_regprocedure('private.netcontact1_verify_company_mailbox(uuid,text,text)')) is distinct from 'faf0bf19600bb7f1ce48406232cc98f4'
     or (select md5(prosrc) from pg_proc where oid=to_regprocedure('private.netcontact1_stage_verified_company_mailbox(uuid,text)')) is distinct from 'b97482b11a15efe4cbcb8fbd040a6cb6'
     or (select md5(prosrc) from pg_proc where oid=to_regprocedure('private.netcontact1_auto_review_verified_company_mailboxes(integer,text,boolean)')) is distinct from '08a2b43b31375178194afe3aeaf8eded'
  then raise exception 'TCI.E.1 exact dependency or consumer source drift'; end if;
end
$precondition$;

create function private.super_ai1_tci_auto_company_contact(
  p_company_id uuid, p_contact_id uuid, p_email text
)
returns boolean
language sql stable security invoker
set search_path = ''
as $function$
  select exists (
    select 1
    from public.network_contacts nc
    join public.network_companies c on c.id=nc.company_id
    join private.netcontact1_verified_company_mailboxes v
      on v.company_id=nc.company_id and v.email=nc.email
    join public.network_data_assertions a on a.id=v.source_assertion_id
    join public.network_data_assertions src on src.id=nc.source_assertion_id
    where c.id=p_company_id and nc.id=p_contact_id and nc.email=p_email
      and c.publication_status='published' and c.archived_at is null
      and nc.publication_status='published' and nc.archived_at is null
      and nc.contact_type in ('general','sales','commercial','info')
      and nc.verification_status='unverified'
      and nc.privacy_classification='company_channel'
      and nc.privacy_legal_basis='not_applicable_company_data'
      and nc.lia_status='not_required' and nc.art14_status='not_required'
      and nc.privacy_review_actor_type='system' and nc.privacy_reviewed_by is null
      and nc.privacy_reviewed_at<=now() and nc.privacy_review_expires_at>now()
      and nc.email=lower(btrim(nc.email))
      and nc.email ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
      -- Conservative V1 role mailbox allowlist. No person, privacy/DPO,
      -- legal, HR, accounts or unspecified role mailbox is auto-admitted.
      and split_part(nc.email,'@',1) in
        ('info','sales','commerciale','commercial','vendite','export',
         'contact','contacts','contatti','kontakt','contacto','contato',
         'tubi','ufficiocommerciale','ufficio.commerciale')
      and not exists(select 1 from public.buyer_rfq_email_suppressions s
                     where s.email_normalized=nc.email)
      and v.revoked_at is null and v.verified_at<=now()
      and v.verified_at>now()-interval '12 months'
      and v.verified_at<=nc.source_obtained_at
      and nc.source_obtained_at<=nc.privacy_reviewed_at
      and a.entity_type='company' and a.entity_id=c.id
      and a.field_path='netcontact1_verified_company_mailbox'
      and a.source_type='public_web' and a.ownership_type='platform_verified'
      and a.review_state='accepted' and a.confidence>=0.99
      and a.captured_at<=v.verified_at
      and a.asserted_value->>'email'=v.email
      and a.asserted_value->>'evidence_scope'='first_party_exact'
      and a.asserted_value->>'mailbox_domain'=split_part(v.email,'@',2)
      and a.source_reference=v.source_reference
      and v.source_reference ~ '^https://[a-zA-Z0-9.-]+/'
      -- Require a direct official contact/sales page, not merely a domain
      -- match or a privacy notice. Existing service evidence is the attestation;
      -- the predicate does not fetch or independently prove webpage contents.
      and regexp_replace(lower(v.source_reference),'[?#].*
      and lower(v.source_reference) !~ '(privacy|gdpr|cookie|datenschutz|data-protection|legal-notice)'
      and a.asserted_value->>'source_host'=lower(split_part(regexp_replace(v.source_reference,'^https://',''),'/',1))
      and (
        lower(split_part(regexp_replace(v.source_reference,'^https://',''),'/',1))=
          lower(regexp_replace(c.website_domain,'^www[.]',''))
        or right(lower(split_part(regexp_replace(v.source_reference,'^https://',''),'/',1)),
                 length(lower(regexp_replace(c.website_domain,'^www[.]','')))+1)
          ='.'||lower(regexp_replace(c.website_domain,'^www[.]',''))
      )
      and private.netcontact1_domain_matches(v.email,c.website_domain)
      and src.entity_type='company' and src.entity_id=c.id
      and src.field_path='netcontact1_public_company_channel_exact'
      and src.source_type='public_web' and src.ownership_type='platform_verified'
      and src.review_state in ('pending','accepted') and src.confidence>=0.99
      and src.captured_at>=v.verified_at and src.captured_at<=nc.privacy_reviewed_at
      and src.asserted_value->>'email'=v.email
      and src.asserted_value->>'evidence_scope'='first_party_exact'
      and src.asserted_value->>'verification_assertion_id'=v.source_assertion_id::text
      and src.source_reference=v.source_reference and nc.source_reference=v.source_reference
      and exists (select 1 from public.network_data_governance_events g
        where g.subject_type='network_contact' and g.subject_id=nc.id
          and g.action='contact_privacy_reviewed' and g.actor_type='system'
          and g.actor_user_id is null and g.occurred_at=nc.privacy_reviewed_at
          and g.after_state->>'publication_status'='published'
          and g.after_state->>'privacy_classification'='company_channel'
          and g.after_state->>'privacy_legal_basis'='not_applicable_company_data'
          and g.after_state->>'lia_status'='not_required'
          and g.after_state->>'art14_status'='not_required'
          and g.after_state->>'privacy_review_actor_type'='system'
          and g.after_state->'privacy_review_expires_at'=to_jsonb(nc.privacy_review_expires_at))
  );
$function$;
revoke all on function private.super_ai1_tci_auto_company_contact(uuid,uuid,text) from public,anon,authenticated,service_role;

-- These three exact CREATE OR REPLACE definitions preserve existing grants
-- and all former manual, tenant, ownership, country, product and delivery
-- predicates. Narrow search, insertion and preflight already call the
-- producer_eligible wrapper and inherit the same contact qualification.

CREATE OR REPLACE FUNCTION private.distinta2_supplier_picker_impl(p_rfq_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
          and ((c.verification_status='verified' and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null)
        or private.super_ai1_tci_auto_company_contact(nc.id,best.network_contact_id,best.email)))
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
$function$
;

CREATE OR REPLACE FUNCTION private.rfqh2_supplier_candidates_impl(p_rfq_id uuid, p_query text DEFAULT NULL::text, p_limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
          and ((c.verification_status='verified' and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null)
        or private.super_ai1_tci_auto_company_contact(nc.id,best.network_contact_id,best.email)))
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
$function$
;

CREATE OR REPLACE FUNCTION private.super_ai1_e1b2_producer_eligible_at(p_rfq_id uuid, p_company_id uuid, p_expected_contact_id uuid, p_expected_email text, p_delivery boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_org uuid;
  v_country text;
  v_contact uuid;
  v_email text;
begin
  if p_rfq_id is null or p_company_id is null or (p_expected_contact_id is null) <> (p_expected_email is null) then return false; end if;
  v_org:=private.super_ai1_e1b2_owner_scope_at(p_rfq_id,p_delivery);
  if v_org is null or exists(select 1 from public.buyer_rfq_campaigns r where r.id=p_rfq_id and r.marketplace_request_id is not null) then return false; end if;

  -- First release slice: producer only; never infer country or role from input.
  select c.country_code into v_country
  from public.network_companies c
  where c.id=p_company_id and c.publication_status='published' and c.archived_at is null
    and exists (
      select 1 from public.network_company_role_assignments a
      join public.network_company_roles r on r.id=a.role_id
      where a.company_id=c.id and r.status='active'
        and r.canonical_key=private.netpro1b_module_role('producers')
    )
    and not exists (
      select 1 from public.organization_network_company_links l
      where l.network_company_id=c.id and l.link_status='active'
    );
  if not found or v_country is null
     or not private.netpro1b_europe_country(v_country)
     or not coalesce(private.netpro1b_allowed_for(v_org,'producers',v_country),false)
  then return false; end if;

  -- Existing privacy-reviewed resolver, narrowed to a verified company channel.
  -- If the canonical choice is unusable, fail closed; do not fall back to caller email.
  select b.network_contact_id,b.email into v_contact,v_email
  from private.rfqh2_best_network_contact(p_company_id) b
  join public.network_contacts c on c.id=b.network_contact_id and c.company_id=p_company_id
  where c.privacy_classification='company_channel'
    and ((c.verification_status='verified' and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null)
        or private.super_ai1_tci_auto_company_contact(p_company_id,b.network_contact_id,b.email))
    and b.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    and not exists (
      select 1 from public.buyer_rfq_email_suppressions s where s.email_normalized=b.email
    );
  if not found or v_contact is null or v_email is null then return false; end if;
  if p_expected_contact_id is not null then
    -- Exact current recipient identity/address, for add and pre-dispatch checks.
    return v_contact=p_expected_contact_id and v_email=p_expected_email;
  end if;
  return true;
end;
$function$
;
,'') ~ '/(contatti|contact|contacts|contact-us|kontakt|kontaktieren|contacto|contato|sales|commerciale|vendite)(/|[.]|$)'
      and lower(v.source_reference) !~ '(privacy|gdpr|cookie|datenschutz|data-protection|legal-notice)'
      and a.asserted_value->>'source_host'=lower(split_part(regexp_replace(v.source_reference,'^https://',''),'/',1))
      and (
        lower(split_part(regexp_replace(v.source_reference,'^https://',''),'/',1))=
          lower(regexp_replace(c.website_domain,'^www[.]',''))
        or right(lower(split_part(regexp_replace(v.source_reference,'^https://',''),'/',1)),
                 length(lower(regexp_replace(c.website_domain,'^www[.]','')))+1)
          ='.'||lower(regexp_replace(c.website_domain,'^www[.]',''))
      )
      and private.netcontact1_domain_matches(v.email,c.website_domain)
      and src.entity_type='company' and src.entity_id=c.id
      and src.field_path='netcontact1_public_company_channel_exact'
      and src.source_type='public_web' and src.ownership_type='platform_verified'
      and src.review_state in ('pending','accepted') and src.confidence>=0.99
      and src.captured_at>=v.verified_at and src.captured_at<=nc.privacy_reviewed_at
      and src.asserted_value->>'email'=v.email
      and src.asserted_value->>'evidence_scope'='first_party_exact'
      and src.asserted_value->>'verification_assertion_id'=v.source_assertion_id::text
      and src.source_reference=v.source_reference and nc.source_reference=v.source_reference
      and exists (select 1 from public.network_data_governance_events g
        where g.subject_type='network_contact' and g.subject_id=nc.id
          and g.action='contact_privacy_reviewed' and g.actor_type='system'
          and g.actor_user_id is null and g.occurred_at=nc.privacy_reviewed_at
          and g.after_state->>'publication_status'='published'
          and g.after_state->>'privacy_classification'='company_channel'
          and g.after_state->>'privacy_legal_basis'='not_applicable_company_data'
          and g.after_state->>'lia_status'='not_required'
          and g.after_state->>'art14_status'='not_required'
          and g.after_state->>'privacy_review_actor_type'='system'
          and g.after_state->'privacy_review_expires_at'=to_jsonb(nc.privacy_review_expires_at))
  );
$function$;
revoke all on function private.super_ai1_tci_auto_company_contact(uuid,uuid,text) from public,anon,authenticated,service_role;

-- These three exact CREATE OR REPLACE definitions preserve existing grants
-- and all former manual, tenant, ownership, country, product and delivery
-- predicates. Narrow search, insertion and preflight already call the
-- producer_eligible wrapper and inherit the same contact qualification.

CREATE OR REPLACE FUNCTION private.distinta2_supplier_picker_impl(p_rfq_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
          and ((c.verification_status='verified' and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null)
        or private.super_ai1_tci_auto_company_contact(nc.id,best.network_contact_id,best.email)))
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
$function$
;

CREATE OR REPLACE FUNCTION private.rfqh2_supplier_candidates_impl(p_rfq_id uuid, p_query text DEFAULT NULL::text, p_limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
          and ((c.verification_status='verified' and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null)
        or private.super_ai1_tci_auto_company_contact(nc.id,best.network_contact_id,best.email)))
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
$function$
;

CREATE OR REPLACE FUNCTION private.super_ai1_e1b2_producer_eligible_at(p_rfq_id uuid, p_company_id uuid, p_expected_contact_id uuid, p_expected_email text, p_delivery boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_org uuid;
  v_country text;
  v_contact uuid;
  v_email text;
begin
  if p_rfq_id is null or p_company_id is null or (p_expected_contact_id is null) <> (p_expected_email is null) then return false; end if;
  v_org:=private.super_ai1_e1b2_owner_scope_at(p_rfq_id,p_delivery);
  if v_org is null or exists(select 1 from public.buyer_rfq_campaigns r where r.id=p_rfq_id and r.marketplace_request_id is not null) then return false; end if;

  -- First release slice: producer only; never infer country or role from input.
  select c.country_code into v_country
  from public.network_companies c
  where c.id=p_company_id and c.publication_status='published' and c.archived_at is null
    and exists (
      select 1 from public.network_company_role_assignments a
      join public.network_company_roles r on r.id=a.role_id
      where a.company_id=c.id and r.status='active'
        and r.canonical_key=private.netpro1b_module_role('producers')
    )
    and not exists (
      select 1 from public.organization_network_company_links l
      where l.network_company_id=c.id and l.link_status='active'
    );
  if not found or v_country is null
     or not private.netpro1b_europe_country(v_country)
     or not coalesce(private.netpro1b_allowed_for(v_org,'producers',v_country),false)
  then return false; end if;

  -- Existing privacy-reviewed resolver, narrowed to a verified company channel.
  -- If the canonical choice is unusable, fail closed; do not fall back to caller email.
  select b.network_contact_id,b.email into v_contact,v_email
  from private.rfqh2_best_network_contact(p_company_id) b
  join public.network_contacts c on c.id=b.network_contact_id and c.company_id=p_company_id
  where c.privacy_classification='company_channel'
    and ((c.verification_status='verified' and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null)
        or private.super_ai1_tci_auto_company_contact(p_company_id,b.network_contact_id,b.email))
    and b.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    and not exists (
      select 1 from public.buyer_rfq_email_suppressions s where s.email_normalized=b.email
    );
  if not found or v_contact is null or v_email is null then return false; end if;
  if p_expected_contact_id is not null then
    -- Exact current recipient identity/address, for add and pre-dispatch checks.
    return v_contact=p_expected_contact_id and v_email=p_expected_email;
  end if;
  return true;
end;
$function$
;
