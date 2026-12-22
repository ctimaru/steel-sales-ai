-- NET-PRO-CATALOG1.F.2 — Provider-confirmed paid periods, atomic entitlement unlock.
-- This function is callable by service_role ONLY. The browser cannot grant access.
-- Payment validation (signed Stripe webhook + fresh Stripe API readback) happens
-- in the Next.js server before these protected transactional writes.

create or replace function public.netpro_f2_apply_paid_period(
 p_intent_id uuid,p_session_id text,p_subscription_id text,p_customer_id text,
 p_price_id text,p_invoice_id text,p_paid_until timestamptz
)
returns jsonb
language plpgsql volatile security invoker set search_path=''
as $$
declare
 v public.network_pro_checkout_intents%rowtype;
begin
 if coalesce((select auth.role()),'')<>'service_role' then
   raise exception 'Billing service authority required' using errcode='42501';
 end if;
 if p_paid_until is null or p_session_id !~ '^cs_[A-Za-z0-9_]+$'
    or p_subscription_id !~ '^sub_[A-Za-z0-9_]+$'
    or p_customer_id !~ '^cus_[A-Za-z0-9_]+$'
    or p_invoice_id !~ '^in_[A-Za-z0-9_]+$'
    or p_price_id !~ '^price_[A-Za-z0-9]+$'
    or p_paid_until<=now()
    or p_paid_until>now()+interval '370 days' then
   raise exception 'Invalid paid period' using errcode='22023';
 end if;
 select * into v from public.network_pro_checkout_intents
  where id=p_intent_id for update;
 if not found or v.status not in ('pending','paid') or
    v.stripe_checkout_session_id is distinct from p_session_id or
    v.stripe_price_id is distinct from p_price_id or
    (v.stripe_subscription_id is not null and v.stripe_subscription_id<>p_subscription_id) or
    (v.stripe_customer_id is not null and v.stripe_customer_id<>p_customer_id) then
   raise exception 'Checkout/subscription binding not accepted' using errcode='42501';
 end if;
 if v.paid_until is not null and p_paid_until<=v.paid_until then
   return jsonb_build_object('status','already_recorded','contract','netpro-f2-v1');
 end if;

 -- This paid row is the subscription-scoped entitlement; the manual ledger is untouched.
 update public.network_pro_checkout_intents set
   stripe_subscription_id=p_subscription_id,stripe_customer_id=p_customer_id,
   paid_until=p_paid_until,last_paid_invoice_id=p_invoice_id,
   status='paid',updated_at=now()
 where id=v.id;

 return jsonb_build_object('status','active','contract','netpro-f2-v1',
   'modules',cardinality(v.module_keys),'paid_until',p_paid_until);
end;
$$;
revoke all on function public.netpro_f2_apply_paid_period(uuid,text,text,text,text,text,timestamptz)
 from public,anon,authenticated;
grant execute on function public.netpro_f2_apply_paid_period(uuid,text,text,text,text,text,timestamptz)
 to service_role;

-- End this subscription only. Never append a module-wide revocation to the shared ledger.
-- A delayed or duplicated invoice.paid cannot re-grant after status is canceled.
create or replace function public.netpro_f2_end_subscription(
 p_subscription_id text,p_customer_id text,p_event_id text
)
returns jsonb
language plpgsql volatile security invoker set search_path=''
as $$
declare
 v public.network_pro_checkout_intents%rowtype;
begin
 if coalesce((select auth.role()),'')<>'service_role' then
   raise exception 'Billing service authority required' using errcode='42501';
 end if;
 if p_subscription_id !~ '^sub_[A-Za-z0-9_]+$'
    or p_customer_id !~ '^cus_[A-Za-z0-9_]+$'
    or p_event_id !~ '^evt_[A-Za-z0-9_]+$' then
   raise exception 'Invalid subscription end' using errcode='22023';
 end if;
 select * into v from public.network_pro_checkout_intents
   where stripe_subscription_id=p_subscription_id and
   stripe_customer_id=p_customer_id for update;
 if not found then
   return jsonb_build_object('status','not_found');
 end if;
 if v.status in ('expired','canceled') then
   return jsonb_build_object('status','already_ended');
 end if;
 if v.status<>'paid' then
   update public.network_pro_checkout_intents
      set status='canceled',updated_at=now() where id=v.id;
   return jsonb_build_object('status','canceled_no_grants');
 end if;
 update public.network_pro_checkout_intents
    set status='canceled',updated_at=now() where id=v.id;
 return jsonb_build_object('status','revoked');
end;
$$;
revoke all on function public.netpro_f2_end_subscription(text,text,text)
 from public,anon,authenticated;
grant execute on function public.netpro_f2_end_subscription(text,text,text)
 to service_role;

-- Expired pending Checkout sessions are released for a new attempt. An authenticated
-- browser cannot update their status or create replacement subscriptions.
create or replace function public.netpro_f2_expire_checkout(
 p_session_id text
)
returns jsonb
language plpgsql volatile security invoker set search_path=''
as $$
begin
 if coalesce((select auth.role()),'')<>'service_role' then
   raise exception 'Billing service authority required' using errcode='42501';
 end if;
 update public.network_pro_checkout_intents
   set status='expired',updated_at=now()
 where stripe_checkout_session_id=p_session_id and status='pending';
 return jsonb_build_object('status','processed');
end;
$$;
revoke all on function public.netpro_f2_expire_checkout(text) from public,anon,authenticated;
grant execute on function public.netpro_f2_expire_checkout(text) to service_role;

create or replace function private.netpro1b_allowed_for(
  p_organization_id uuid,p_module text,p_country text
)
returns boolean language plpgsql stable security definer set search_path=''
as $$
declare
  v_user uuid := (select auth.uid());
  v_country text := upper(coalesce(p_country,''));
  v_event public.organization_product_entitlement_events%rowtype;
  v_territory text;
begin
  if v_user is null or private.netpro1b_module_role(p_module) is null
     or not private.netpro1b_europe_country(v_country) then
    return false;
  end if;

  if private.is_platform_superadmin() then
    return true;
  end if;

  if not exists(
    select 1 from public.organization_memberships m
    join public.organizations o on o.id=m.organization_id
    where m.user_id=v_user and m.organization_id=p_organization_id
      and m.status='active' and o.onboarding_status is distinct from 'suspended'
  ) then
    return false;
  end if;

  -- Existing full-network PRO users continue with their already-governed access.
  if private.pa1_3_network_access_allowed_for(p_organization_id) then
    return true;
  end if;

  -- Territory EU includes Italy. IT never unlocks RO or any other country.
  for v_territory in
    select unnest(case when v_country='IT'
      then array['eu','it']::text[] else array['eu']::text[] end)
  loop
    select * into v_event
    from public.organization_product_entitlement_events e
    where e.organization_id=p_organization_id
      and e.product_key='network_pro_'||p_module||'_'||v_territory
      and e.effective_at<=now()
    order by e.effective_at desc,e.event_order desc
    limit 1;

    if found and v_event.event_type='granted'
       and (v_event.expires_at is null or v_event.expires_at>now()) then
      return true;
    end if;
  end loop;
  -- Billing is additive; cancellation/expiry cannot shadow a manual or pilot grant.
  return exists(
    select 1 from public.network_pro_checkout_intents i
    where i.organization_id=p_organization_id and i.status='paid'
      and i.stripe_subscription_id is not null and i.paid_until>now()
      and p_module=any(i.module_keys)
      and (i.territory='EU' or (i.territory='IT' and v_country='IT'))
  );
end;
$$;
