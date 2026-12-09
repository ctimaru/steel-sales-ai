-- E.1.B.2 candidate, rehearsal only; deliberately NOT a migration.
-- Private invoker: call from the canonical trusted RFQ routines after review.
-- A true result is eligibility only, never evidence of stock or permission to send.
create function private.super_ai1_e1b2_producer_eligible(
  p_rfq_id uuid, p_company_id uuid,
  p_expected_contact_id uuid default null, p_expected_email text default null
)
returns boolean language plpgsql stable security invoker set search_path=''
as $$
declare
  v_user uuid := (select auth.uid());
  v_org uuid;
  v_country text;
  v_contact uuid;
  v_email text;
begin
  if v_user is null or coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'false'
     or p_rfq_id is null or p_company_id is null
     or (p_expected_contact_id is null) <> (p_expected_email is null) then
    return false;
  end if;
  -- Owner-bound draft and current legal/purchasing authority, not client scope.
  select r.organization_id into v_org
  from public.buyer_rfq_campaigns r
  join public.organizations o on o.id=r.organization_id
  join public.organization_memberships m on m.organization_id=r.organization_id
  where r.id=p_rfq_id and r.owner_user_id=v_user and r.status in ('draft','ready')
    and r.marketplace_request_id is null
    and m.user_id=v_user and m.status='active' and m.role in ('admin','member')
    and o.onboarding_status='completed'
    and not private.office_write_denied(r.organization_id,'purchasing');
  if not found or v_org is null then return false; end if;
  if (public.lr5_account_lifecycle_state()->>'access_suspended') is distinct from 'false'
     or (public.lr5_current_legal_acceptance_state()->>'accepted') is distinct from 'true'
  then return false; end if;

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
      where l.network_company_id=c.id and l.organization_id=v_org and l.link_status='active'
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
    and c.verification_status='verified'
    and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null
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
$$;
revoke all on function private.super_ai1_e1b2_producer_eligible(uuid,uuid,uuid,text)
  from public,anon,authenticated,service_role;
